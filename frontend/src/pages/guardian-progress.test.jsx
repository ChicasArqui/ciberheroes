// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GuardianSpacePage from './GuardianSpacePage.jsx';
import * as api from '../services/api.js';

vi.mock('../services/api.js', () => ({
  getGuardianFamily: vi.fn(),
  getChildProfiles: vi.fn(),
  getGuardianProfileProgress: vi.fn(),
  createChildProfile: vi.fn(),
  updateChildProfile: vi.fn(),
  resetChildProfilePin: vi.fn(),
  deleteChildProfile: vi.fn(),
  logoutGuardian: vi.fn()
}));

const luna = { id: '66a000000000000000000001', nickname: 'Luna', avatarId: 'zorro' };
const lola = { id: '66a000000000000000000002', nickname: 'Lola', avatarId: 'conejo' };

function progressFor(profile, xp = 0) {
  return {
    profile,
    progress: {
      xp,
      completedLevelIds: xp ? ['desconocidos'] : [],
      modules: [{ id: 'contacto-seguro', title: 'Contacto seguro', completedLevels: xp ? 1 : 0, totalLevels: 5 }]
    }
  };
}

async function openProgress(profile) {
  fireEvent.click(await screen.findByRole('button', { name: `Ver progreso de ${profile.nickname}` }));
  return within(screen.getByRole('region', { name: `Progreso de ${profile.nickname}` }));
}

function renderGuardian() {
  const onLogin = vi.fn();
  render(<GuardianSpacePage onLogin={onLogin} onHome={vi.fn()} />);
  return onLogin;
}

beforeEach(() => {
  vi.resetAllMocks();
  api.getGuardianFamily.mockResolvedValue({ familyCode: 'A7K9M2PX' });
  api.getChildProfiles.mockResolvedValue({ profiles: [luna, lola] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('progreso en el espacio del Guardián', () => {
  it('muestra el progreso del perfil elegido y devuelve el foco al cerrar', async () => {
    api.getGuardianProfileProgress.mockResolvedValue(progressFor(luna, 50));
    renderGuardian();

    const panel = await openProgress(luna);
    expect(await panel.findByText('50 XP')).toBeTruthy();
    expect(panel.getByText('Contacto seguro')).toBeTruthy();
    expect(panel.getByText('1 de 5 niveles aprobados')).toBeTruthy();
    expect(api.getGuardianProfileProgress).toHaveBeenCalledWith(luna.id, { signal: expect.any(AbortSignal) });

    fireEvent.click(panel.getByRole('button', { name: 'Cerrar progreso' }));
    expect(screen.queryByRole('region', { name: 'Progreso de Luna' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ver progreso de Luna' }));
  });

  it('quita las cifras previas y solo muestra sin actividad cuando la API confirma progreso vacío', async () => {
    api.getGuardianProfileProgress.mockResolvedValueOnce(progressFor(luna, 50));
    let resolveLola;
    api.getGuardianProfileProgress.mockReturnValueOnce(new Promise(resolve => { resolveLola = resolve; }));
    renderGuardian();

    await (await openProgress(luna)).findByText('50 XP');
    const panel = await openProgress(lola);
    expect(panel.getByRole('status').textContent).toBe('Cargando progreso…');
    expect(screen.queryByText('50 XP')).toBeNull();
    expect(panel.queryByText('Sin actividad')).toBeNull();

    await act(async () => { resolveLola(progressFor(lola)); });
    expect(panel.getByText('Sin actividad')).toBeTruthy();
    expect(panel.getByText('0 de 5 niveles aprobados')).toBeTruthy();
  });

  it('ignora una respuesta que llega después de seleccionar otro perfil', async () => {
    let resolveLuna;
    api.getGuardianProfileProgress
      .mockReturnValueOnce(new Promise(resolve => { resolveLuna = resolve; }))
      .mockResolvedValueOnce(progressFor(lola, 75));
    renderGuardian();

    await openProgress(luna);
    const firstSignal = api.getGuardianProfileProgress.mock.calls[0][1].signal;
    const panel = await openProgress(lola);
    expect(firstSignal.aborted).toBe(true);
    await panel.findByText('75 XP');

    await act(async () => { resolveLuna(progressFor(luna, 50)); });
    expect(panel.getByText('75 XP')).toBeTruthy();
    expect(screen.queryByText('50 XP')).toBeNull();
  });

  it.each([
    ['error de red', new Error('Network error')],
    ['respuesta 500', Object.assign(new Error('INTERNAL_SERVER_ERROR'), { status: 500 })]
  ])('permite reintentar tras %s', async (_scenario, error) => {
    api.getGuardianProfileProgress
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(progressFor(luna, 50));
    renderGuardian();

    const panel = await openProgress(luna);
    expect((await panel.findByRole('alert')).textContent).toMatch(/No pudimos cargar/);
    expect(panel.queryByText('Sin actividad')).toBeNull();
    fireEvent.click(panel.getByRole('button', { name: 'Reintentar' }));
    expect(await panel.findByText('50 XP')).toBeTruthy();
    expect(api.getGuardianProfileProgress).toHaveBeenCalledTimes(2);
  });

  it('conserva el foco al reintentar con Enter y lo lleva al título al cargar el progreso', async () => {
    const user = userEvent.setup();
    let resolveRetry;
    api.getGuardianProfileProgress
      .mockRejectedValueOnce(new Error('Network error'))
      .mockReturnValueOnce(new Promise(resolve => { resolveRetry = resolve; }));
    renderGuardian();

    const panel = await openProgress(luna);
    const retryButton = await panel.findByRole('button', { name: 'Reintentar' });
    retryButton.focus();
    await user.keyboard('{Enter}');

    expect(panel.getByRole('status').textContent).toBe('Cargando progreso…');
    expect(panel.getByRole('button', { name: 'Reintentar' })).toBe(retryButton);
    expect(document.activeElement).toBe(retryButton);
    await user.keyboard('{Enter}');
    expect(api.getGuardianProfileProgress).toHaveBeenCalledTimes(2);

    await act(async () => { resolveRetry(progressFor(luna, 50)); });
    expect(panel.getByText('50 XP')).toBeTruthy();
    expect(document.activeElement).toBe(panel.getByRole('heading', { name: 'Progreso de Luna' }));
  });

  it('limpia el panel y vuelve al login cuando la sesión del Guardián vence', async () => {
    api.getGuardianProfileProgress.mockRejectedValue(
      Object.assign(new Error('AUTHENTICATION_REQUIRED'), { status: 401 })
    );
    const onLogin = renderGuardian();

    await openProgress(luna);
    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledOnce();
      expect(screen.queryByRole('region', { name: 'Progreso de Luna' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Ver progreso de Luna' })).toBeNull();
    });
  });

  it('retira un perfil que la API confirma que ya no está disponible', async () => {
    api.getGuardianProfileProgress.mockRejectedValue(
      Object.assign(new Error('PROFILE_NOT_FOUND'), { status: 404, code: 'PROFILE_NOT_FOUND' })
    );
    renderGuardian();

    await openProgress(luna);
    expect(await screen.findByText('Este perfil ya no está disponible.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ver progreso de Luna' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ver progreso de Lola' })).toBeTruthy();
  });

  it('cierra el progreso abierto cuando el Guardián da de baja ese perfil', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    api.getGuardianProfileProgress.mockResolvedValue(progressFor(luna, 50));
    api.deleteChildProfile.mockResolvedValue({});
    renderGuardian();

    await (await openProgress(luna)).findByText('50 XP');
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar perfil de Luna' }));
    await screen.findByText(/El perfil de Luna se dio de baja/);
    expect(screen.queryByText('50 XP')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ver progreso de Luna' })).toBeNull();
  });

  it('cancela la lectura pendiente en cuanto empieza la baja y conserva el panel de otro perfil', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    let resolveLuna;
    let rejectDeletion;
    api.getGuardianProfileProgress
      .mockReturnValueOnce(new Promise(resolve => { resolveLuna = resolve; }))
      .mockResolvedValueOnce(progressFor(lola, 75));
    api.deleteChildProfile.mockImplementationOnce(() => new Promise((_, reject) => { rejectDeletion = reject; }));
    renderGuardian();

    await openProgress(luna);
    const lunaSignal = api.getGuardianProfileProgress.mock.calls[0][1].signal;
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar perfil de Luna' }));
    expect(lunaSignal.aborted).toBe(true);
    expect(screen.queryByRole('region', { name: 'Progreso de Luna' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ver progreso de Luna' }).disabled).toBe(true);

    const panel = await openProgress(lola);
    expect(await panel.findByText('75 XP')).toBeTruthy();
    await act(async () => {
      resolveLuna(progressFor(luna, 50));
      rejectDeletion(Object.assign(new Error('PROFILE_NOT_FOUND'), { status: 404, code: 'PROFILE_NOT_FOUND' }));
    });
    expect(screen.queryByRole('button', { name: 'Ver progreso de Luna' })).toBeNull();
    expect(screen.queryByText('50 XP')).toBeNull();
    expect(panel.getByText('75 XP')).toBeTruthy();
  });

  it('mantiene cerradas las fichas de progreso mientras cada baja siga pendiente', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    let rejectLunaDeletion;
    let resolveLolaDeletion;
    api.getGuardianProfileProgress.mockResolvedValue(progressFor(luna, 50));
    api.deleteChildProfile
      .mockReturnValueOnce(new Promise((_, reject) => { rejectLunaDeletion = reject; }))
      .mockReturnValueOnce(new Promise(resolve => { resolveLolaDeletion = resolve; }));
    renderGuardian();

    await (await openProgress(luna)).findByText('50 XP');
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar perfil de Luna' }));
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar perfil de Lola' }));

    const lunaProgress = screen.getByRole('button', { name: 'Ver progreso de Luna' });
    const lolaProgress = screen.getByRole('button', { name: 'Ver progreso de Lola' });
    expect(lunaProgress.disabled).toBe(true);
    expect(lolaProgress.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Eliminar perfil de Luna' }).disabled).toBe(true);
    expect(screen.queryByRole('region', { name: 'Progreso de Luna' })).toBeNull();

    await act(async () => { resolveLolaDeletion({}); });
    expect(screen.queryByRole('button', { name: 'Ver progreso de Lola' })).toBeNull();
    expect(lunaProgress.disabled).toBe(true);
    expect(screen.queryByText('50 XP')).toBeNull();
    expect(api.getGuardianProfileProgress).toHaveBeenCalledTimes(1);

    await act(async () => { rejectLunaDeletion(new Error('Network error')); });
    expect(screen.getByRole('alert').textContent).toMatch(/No pudimos eliminar el perfil/);
    expect(lunaProgress.disabled).toBe(false);
    expect(screen.queryByRole('region', { name: 'Progreso de Luna' })).toBeNull();
    expect(await (await openProgress(luna)).findByText('50 XP')).toBeTruthy();
  });
});
