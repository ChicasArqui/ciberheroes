// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ChildAccessPage from './ChildAccessPage.jsx';
import * as api from '../services/api.js';

vi.mock('../services/api.js', () => ({
  getChildSession: vi.fn(),
  getChildLessons: vi.fn(),
  getChildProfile: vi.fn(),
  updateChildProfilePersonalization: vi.fn(),
  selectChildFamily: vi.fn(),
  loginChild: vi.fn(),
  changeChildPin: vi.fn()
}));

const unauthenticated = () => Object.assign(
  new Error('CHILD_AUTHENTICATION_REQUIRED'),
  { code: 'CHILD_AUTHENTICATION_REQUIRED', status: 401 }
);

beforeEach(() => {
  vi.resetAllMocks();
  api.getChildSession.mockRejectedValue(unauthenticated());
  api.getChildLessons.mockResolvedValue([]);
  api.getChildProfile.mockReset();
  api.updateChildProfilePersonalization.mockReset();
});

afterEach(() => cleanup());

describe('acceso de CiberHéroe', () => {
  it('selecciona familia y perfil, aplica PIN obligatorio y valida el espacio antes de mostrarlo', async () => {
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild.mockResolvedValue({});
    api.changeChildPin.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: true }
      })
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
      });
    api.getChildLessons.mockResolvedValue([
      { id: 1, title: 'Contraseñas seguras', description: 'Protege tus cuentas.' }
    ]);

    render(<ChildAccessPage onExit={vi.fn()} />);

    fireEvent.change(await screen.findByLabelText('Código familiar'), {
      target: { value: 'AB23CD45' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    fireEvent.click(await screen.findByRole('button', { name: /Pipo/ }));
    fireEvent.change(screen.getByLabelText('PIN de seis dígitos'), {
      target: { value: '123456' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a mi aventura' }));

    const newPinInput = await screen.findByLabelText('Nuevo PIN de seis dígitos');
    const confirmationPinInput = screen.getByLabelText('Repite tu nuevo PIN');
    expect(newPinInput.type).toBe('password');
    expect(confirmationPinInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar PIN nuevo' }));
    expect(newPinInput.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar confirmación del PIN' }));
    expect(confirmationPinInput.type).toBe('text');

    expect(api.loginChild).toHaveBeenCalledWith({
      profileId: 'profile-1',
      pin: '123456'
    });

    fireEvent.change(screen.getByLabelText('Nuevo PIN de seis dígitos'), {
      target: { value: '654321' }
    });
    fireEvent.change(screen.getByLabelText('Repite tu nuevo PIN'), {
      target: { value: '654321' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar PIN' }));

    expect(await screen.findByText('Contraseñas seguras')).toBeTruthy();
    expect(api.changeChildPin).toHaveBeenCalledWith({
      newPin: '654321',
      confirmationPin: '654321'
    });
    expect(api.getChildLessons).toHaveBeenCalledOnce();
  });

  it('no muestra el espacio infantil si falla la comprobación de sesión', async () => {
    api.getChildSession.mockRejectedValueOnce(Object.assign(
      new Error('INTERNAL_SERVER_ERROR'),
      { code: 'INTERNAL_SERVER_ERROR', status: 500 }
    ));

    render(<ChildAccessPage onExit={vi.fn()} />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'No pudimos comprobar tu sesión. Reintenta en un momento.'
    );
    expect(screen.queryByText('Contraseñas seguras')).toBeNull();
  });

  it('permite reintentar el cierre desde la selección familiar', async () => {
    const onExit = vi.fn();
    render(<ChildAccessPage onExit={onExit} />);

    fireEvent.click(await screen.findByRole('button', { name: '← Volver a los roles' }));

    await waitFor(() => expect(onExit).toHaveBeenCalledOnce());
  });

  it('abre Mi héroe desde el espacio infantil y consulta la personalización', async () => {
    const onExit = vi.fn();
    api.getChildSession.mockResolvedValueOnce({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        mustChangePin: false
      }
    });
    api.getChildLessons.mockResolvedValueOnce([]);
    api.getChildProfile.mockResolvedValueOnce({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        scale: 1,
        equippedAccessoryId: null
      }
    });

    render(<ChildAccessPage onExit={onExit} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mi héroe' }));

    expect(await screen.findByRole('heading', { name: /Vestidor.*Personalización/ })).toBeTruthy();
    expect(api.getChildProfile).toHaveBeenCalledOnce();
    expect(screen.getAllByRole('button', { name: 'Cerrar sesión' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(onExit).toHaveBeenCalledOnce();
  });
});
