// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ChildHeroPage from './ChildHeroPage.jsx';
import * as api from '../services/api.js';

vi.mock('../services/api.js', () => ({
  getChildProfile: vi.fn(),
  updateChildProfilePersonalization: vi.fn()
}));

const initialProfile = {
  id: 'profile-1',
  nickname: 'Pipo',
  avatarId: 'zorro',
  scale: 1,
  equippedAccessoryId: null
};

beforeEach(() => {
  vi.resetAllMocks();
  api.getChildProfile.mockResolvedValue({ profile: initialProfile });
});

afterEach(() => cleanup());

describe('personalización de Mi héroe', () => {
  it('mantiene el logo del sitio y vuelve a las aventuras al seleccionarlo', async () => {
    const onBack = vi.fn();
    render(<ChildHeroPage profile={initialProfile} onBack={onBack} onExit={vi.fn()} />);

    fireEvent.click(await screen.findByRole('link', { name: 'CiberHéroes, inicio' }));

    expect(onBack).toHaveBeenCalledOnce();
  });

  it('previsualiza y envía solo los campos cambiados', async () => {
    api.updateChildProfilePersonalization.mockResolvedValue({
      profile: {
        ...initialProfile,
        nickname: 'Nova',
        avatarId: 'gato',
        scale: 1.2
      }
    });
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    const nickname = await screen.findByLabelText('Apodo');
    fireEvent.change(nickname, { target: { value: ' Nova ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gato' }));
    fireEvent.click(screen.getByRole('radio', { name: /1\.2× Grande/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await screen.findByText('¡Tu héroe quedó guardado!');
    expect(api.updateChildProfilePersonalization).toHaveBeenCalledWith({
      nickname: 'Nova',
      avatarId: 'gato',
      scale: 1.2
    });
  });

  it('conserva el apodo editado y muestra duplicados junto al campo', async () => {
    api.updateChildProfilePersonalization.mockRejectedValueOnce(Object.assign(
      new Error('NICKNAME_ALREADY_EXISTS'),
      { code: 'NICKNAME_ALREADY_EXISTS', status: 409 }
    ));
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    const nickname = await screen.findByLabelText('Apodo');
    fireEvent.change(nickname, { target: { value: 'Nova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Ese apodo ya está en uso en tu familia. Prueba con otro.'
    );
    expect(nickname.value).toBe('Nova');
  });

  it('descarta cambios restaurando los datos confirmados sin llamar al PATCH', async () => {
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    fireEvent.change(await screen.findByLabelText('Apodo'), {
      target: { value: 'Nova' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));

    expect(screen.getByLabelText('Apodo').value).toBe('Pipo');
    expect(api.updateChildProfilePersonalization).not.toHaveBeenCalled();
  });

  it('permite probar la vista previa, pero no simula guardado si falta la API', async () => {
    api.getChildProfile.mockRejectedValueOnce(Object.assign(new Error('not found'), {
      status: 404
    }));
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    expect(await screen.findByText(/La API de personalización aún no está disponible/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Apodo'), {
      target: { value: 'Nova' }
    });

    expect(screen.getByRole('button', { name: 'Guardar cambios' }).disabled).toBe(true);
    expect(screen.getByLabelText('Apodo').value).toBe('Nova');
    expect(api.updateChildProfilePersonalization).not.toHaveBeenCalled();
  });

  it('mantiene una selección temporal al recibir incompatibilidad de accesorio', async () => {
    const profileWithAccessory = {
      ...initialProfile,
      equippedAccessoryId: 'escudo_prisma'
    };
    api.getChildProfile.mockResolvedValueOnce({ profile: profileWithAccessory });
    api.updateChildProfilePersonalization.mockRejectedValueOnce(Object.assign(
      new Error('INCOMPATIBLE_ACCESSORY'),
      { code: 'INCOMPATIBLE_ACCESSORY', status: 409 }
    ));
    render(<ChildHeroPage profile={profileWithAccessory} onBack={vi.fn()} onExit={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Gato' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(api.updateChildProfilePersonalization).toHaveBeenCalledWith({
      avatarId: 'gato'
    }));
    expect((await screen.findByRole('status')).textContent).toContain(
      'Ese accesorio no combina con el avatar elegido.'
    );
    expect(screen.getByRole('button', { name: 'Gato' }).getAttribute('aria-pressed')).toBe('true');
  });
});
