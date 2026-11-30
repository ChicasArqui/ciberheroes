// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App.jsx';

const { getGuardianFamily, getChildProfiles, logoutGuardian } = vi.hoisted(() => ({
  getGuardianFamily: vi.fn(),
  getChildProfiles: vi.fn(),
  logoutGuardian: vi.fn()
}));

vi.mock('./services/api.js', async (importOriginal) => ({
  ...await importOriginal(),
  getGuardianFamily,
  getChildProfiles,
  logoutGuardian
}));

beforeEach(() => {
  getGuardianFamily.mockReset();
  getGuardianFamily.mockResolvedValue({ familyCode: 'AB23CD45' });
  getChildProfiles.mockReset();
  getChildProfiles.mockResolvedValue({ profiles: [] });
  logoutGuardian.mockReset();
  logoutGuardian.mockResolvedValue({});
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
