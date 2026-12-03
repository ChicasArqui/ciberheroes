// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App.jsx';

const {
  getGuardianFamily,
  getChildProfiles,
  logoutChild,
  logoutGuardian,
  getChildSession,
  getChildLearningMap,
  getChildProgress,
  selectChildFamily,
  loginChild,
  changeChildPin
} = vi.hoisted(() => ({
  getGuardianFamily: vi.fn(),
  getChildProfiles: vi.fn(),
  logoutChild: vi.fn(),
  logoutGuardian: vi.fn(),
  getChildSession: vi.fn(),
  getChildLearningMap: vi.fn(),
  getChildProgress: vi.fn(),
  selectChildFamily: vi.fn(),
  loginChild: vi.fn(),
  changeChildPin: vi.fn()
}));

vi.mock('./services/api.js', async (importOriginal) => ({
  ...await importOriginal(),
  getGuardianFamily,
  getChildProfiles,
  logoutChild,
  logoutGuardian,
  getChildSession,
  getChildLearningMap,
  getChildProgress,
  selectChildFamily,
  loginChild,
  changeChildPin
}));

beforeEach(() => {
  getGuardianFamily.mockReset();
  getGuardianFamily.mockResolvedValue({ familyCode: 'AB23CD45' });
  getChildProfiles.mockReset();
  getChildProfiles.mockResolvedValue({ profiles: [] });
  logoutChild.mockReset();
  logoutChild.mockResolvedValue({});
  logoutGuardian.mockReset();
  logoutGuardian.mockResolvedValue({});
  getChildSession.mockReset();
  getChildSession.mockRejectedValue(Object.assign(new Error('CHILD_AUTHENTICATION_REQUIRED'), {
    code: 'CHILD_AUTHENTICATION_REQUIRED',
    status: 401
  }));
  getChildLearningMap.mockReset();
  getChildLearningMap.mockResolvedValue({ catalogVersion: 'mapa-demo-1', modules: [] });
  getChildProgress.mockReset();
  getChildProgress.mockResolvedValue({ progress: { xp: 0, gems: 0, completedLevelIds: [] } });
  selectChildFamily.mockReset();
  loginChild.mockReset();
  changeChildPin.mockReset();
});

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('navegación del encabezado', () => {
  it('oculta el acceso redundante en login y permite volver al inicio desde el logo', () => {
    window.history.replaceState({}, '', '/#guardian-login');
    render(<App />);

    const header = screen.getByRole('banner');
    expect(within(header).queryByRole('button', { name: /Iniciar sesión/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeTruthy();

    fireEvent.click(within(header).getByRole('link', { name: 'CiberHéroes, inicio' }));

    expect(screen.getByRole('heading', {
      name: /Tu próxima aventura empieza aquí/
    })).toBeTruthy();
  });

  it('mantiene el acceso de login en las demás pantallas', () => {
    window.history.replaceState({}, '', '/#roles');
    render(<App />);

    expect(within(screen.getByRole('banner')).getByRole('button', {
      name: /Iniciar sesión/
    })).toBeTruthy();
  });

  it('muestra el formulario nuevo al elegir Guardián aunque haya una sesión anterior', async () => {
    window.history.replaceState({}, '', '/#roles');
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Soy Guardián/ }));

    expect(await screen.findByLabelText('Tu correo electrónico')).toBeTruthy();
    expect(getGuardianFamily).not.toHaveBeenCalled();
    expect(screen.queryByText('AB23CD45')).toBeNull();
  });

  it('conecta Soy CiberHéroe con el acceso infantil sin mostrar pantallas protegidas', async () => {
    window.history.replaceState({}, '', '/#roles');
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Soy CiberHéroe/ }));

    expect(await screen.findByLabelText('Código familiar')).toBeTruthy();
    expect(getChildSession).toHaveBeenCalledOnce();
    expect(screen.queryByText('El acceso de CiberHéroe se integrará en una tarea posterior.')).toBeNull();
    expect(screen.queryByText('Contraseñas seguras')).toBeNull();
  });

  it('cierra la sesión infantil cuando se vuelve atrás con el navegador', async () => {
    window.history.replaceState({ screen: 'roles' }, '', '#roles');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Soy CiberHéroe/ }));
    await screen.findByLabelText('Código familiar');

    window.history.back();

    expect(await screen.findByRole('heading', {
      name: '¿Quién se une a la aventura?'
    })).toBeTruthy();
    expect(logoutChild).toHaveBeenCalledOnce();
    expect(logoutGuardian).not.toHaveBeenCalled();
  });

  it('vuelve a roles desde el código familiar cuando no hay sesión infantil activa', async () => {
    logoutChild.mockRejectedValueOnce(Object.assign(
      new Error('CHILD_AUTHENTICATION_REQUIRED'),
      { status: 401 }
    ));
    window.history.replaceState({ screen: 'roles' }, '', '#roles');
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Soy CiberHéroe/ }));
    await screen.findByLabelText('Código familiar');
    fireEvent.click(screen.getByRole('button', { name: '← Volver a los roles' }));

    expect(await screen.findByRole('heading', {
      name: '¿Quién se une a la aventura?'
    })).toBeTruthy();
    expect(logoutChild).toHaveBeenCalledOnce();
    expect(logoutGuardian).not.toHaveBeenCalled();
  });

  it('cierra la sesión al retroceder y oculta los datos mientras espera', async () => {
    let finishLogout;
    logoutGuardian.mockReturnValue(new Promise((resolve) => {
      finishLogout = resolve;
    }));
    window.history.replaceState({ screen: 'roles' }, '', '/#roles');
    window.history.pushState({ screen: 'guardian-space' }, '', '#guardian-space');
    render(<App />);

    await screen.findByText('Administra los perfiles de tu familia.');
    window.history.back();

    await waitFor(() => expect(logoutGuardian).toHaveBeenCalledOnce());
    expect(screen.getByRole('status').textContent).toBe('Cerrando tu sesión del Guardián…');
    expect(screen.queryByText('AB23CD45')).toBeNull();

    finishLogout();
    expect(await screen.findByRole('heading', {
      name: '¿Quién se une a la aventura?'
    })).toBeTruthy();

    const unauthenticated = Object.assign(new Error('session closed'), { status: 401 });
    getGuardianFamily.mockRejectedValue(unauthenticated);
    getChildProfiles.mockRejectedValue(unauthenticated);
    window.history.forward();

    expect(await screen.findByRole('heading', {
      name: 'Inicia sesión como Guardián'
    })).toBeTruthy();
    expect(screen.queryByText('AB23CD45')).toBeNull();
  });

  it('avisa y permite reintentar si falla el cierre automático', async () => {
    const message = 'No se pudo cerrar la sesión. Reinténtalo antes de dejar este dispositivo.';
    logoutGuardian.mockRejectedValueOnce(new Error('network failure'));
    window.history.replaceState({ screen: 'roles' }, '', '/#roles');
    window.history.pushState({ screen: 'guardian-space' }, '', '#guardian-space');
    render(<App />);

    await screen.findByText('Administra los perfiles de tu familia.');
    window.history.back();

    expect(await screen.findByText(message)).toBeTruthy();
    logoutGuardian.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar cierre de sesión' }));

    await waitFor(() => expect(logoutGuardian).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(message)).toBeNull();
  });
});
