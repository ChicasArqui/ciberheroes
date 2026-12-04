// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ChildHeroPage from './ChildHeroPage.jsx';
import * as api from '../services/api.js';

vi.mock('../services/api.js', () => ({
  getChildAccessories: vi.fn(),
  getChildRedemptionReceipt: vi.fn(),
  getChildShop: vi.fn(),
  getChildProfile: vi.fn(),
  redeemChildAccessory: vi.fn(),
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
  api.getChildAccessories.mockResolvedValue({ accessories: [] });
  api.getChildShop.mockResolvedValue({ gems: 20, accessories: [] });
});

afterEach(() => cleanup());

describe('personalización de Mi héroe', () => {
  it('mantiene los iconos y las secciones del menú del mapa', async () => {
    const onNavigate = vi.fn();
    render(
      <ChildHeroPage
        profile={initialProfile}
        onBack={vi.fn()}
        onNavigate={onNavigate}
        onExit={vi.fn()}
      />
    );

    const navigation = screen.getByRole('navigation', {
      name: 'Espacio del CiberHéroe'
    });
    expect(navigation.closest('aside').classList.contains('child-learning-sidebar')).toBe(true);
    expect(screen.getByText('⭐ Espacio del Héroe ⭐')).toBeTruthy();
    const items = within(navigation).getAllByRole('button');

    expect(items.map((item) => item.textContent.trim())).toEqual([
      '1. Inicio',
      '2. Mapa',
      '3. Mi Héroe',
      '4. Tienda Mágica',
      '5. Sala de Trofeos'
    ]);
    expect(items[2].getAttribute('aria-current')).toBe('page');
    expect(items[2].querySelector('.sidebar-icon-3')).toBeTruthy();
    expect(items[3].querySelector('.sidebar-icon-4')).toBeTruthy();
    expect(items[4].querySelector('.sidebar-icon-5')).toBeTruthy();
    fireEvent.click(items[1]);
    expect(onNavigate).toHaveBeenCalledWith('map');
    fireEvent.click(items[0]);
    expect(onNavigate).toHaveBeenCalledWith('home');
    await waitFor(() => expect(items[3].disabled).toBe(false));
    expect(items[4].disabled).toBe(false);
    fireEvent.click(items[4]);
    expect(onNavigate).toHaveBeenCalledWith('trophies');
  });

  it('abre la tienda desde Mi héroe y vuelve al vestidor', async () => {
    api.getChildShop.mockResolvedValue({
      gems: 20,
      accessories: [{
        id: 'hoja',
        name: 'Hoja',
        priceGems: 15,
        owned: false,
        available: true
      }]
    });
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    const shopButton = await screen.findByRole('button', { name: '4. Tienda Mágica' });
    await waitFor(() => expect(shopButton.disabled).toBe(false));
    fireEvent.click(shopButton);
    expect(await screen.findByRole('heading', { name: 'Accesorios para tu héroe' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Tienda Mágica' })).toBeTruthy();
    expect(shopButton.getAttribute('aria-current')).toBe('page');
    expect(api.getChildShop).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: '3. Mi Héroe' }));
    expect(screen.getByRole('heading', { name: 'Vestidor & Podio de Personalización' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '3. Mi Héroe' }).getAttribute('aria-current')).toBe('page');
  });

  it('permite entrar directamente a la tienda desde la navegación de Inicio', async () => {
    render(
      <ChildHeroPage
        profile={initialProfile}
        initialPanel="shop"
        onBack={vi.fn()}
        onExit={vi.fn()}
      />
    );

    expect(await screen.findByRole('heading', { name: 'Accesorios para tu héroe' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Tienda Mágica' })).toBeTruthy();
    expect(api.getChildShop).toHaveBeenCalledOnce();
  });

  it('muestra el progreso real y los controles inferiores de la barra lateral', async () => {
    const onChangeProfile = vi.fn();
    const onExit = vi.fn();
    render(
      <ChildHeroPage
        profile={initialProfile}
        modules={[{ levels: [{ state: 'COMPLETED' }, { state: 'IN_PROGRESS' }] }]}
        onBack={vi.fn()}
        onChangeProfile={onChangeProfile}
        onExit={onExit}
      />
    );

    expect(screen.getByRole('progressbar', { name: 'Escudo CiberSeguro' })
      .getAttribute('aria-valuenow')).toBe('50');
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar Perfil' }));
    fireEvent.click(within(screen.getByRole('complementary'))
      .getByRole('button', { name: 'Cerrar sesión' }));

    expect(onChangeProfile).toHaveBeenCalledOnce();
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('mantiene el logo del sitio y vuelve a las aventuras al seleccionarlo', async () => {
    const onNavigate = vi.fn();
    render(
      <ChildHeroPage
        profile={initialProfile}
        onBack={vi.fn()}
        onNavigate={onNavigate}
        onExit={vi.fn()}
      />
    );

    fireEvent.click(await screen.findByRole('link', { name: 'CiberHéroes, inicio' }));

    expect(onNavigate).toHaveBeenCalledWith('home');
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

  it('bloquea los campos durante el guardado y notifica el perfil persistido', async () => {
    let resolveUpdate;
    const onProfileSaved = vi.fn();
    api.updateChildProfilePersonalization.mockImplementationOnce(() => (
      new Promise(resolve => {
        resolveUpdate = resolve;
      })
    ));
    render(
      <ChildHeroPage
        profile={initialProfile}
        onBack={vi.fn()}
        onProfileSaved={onProfileSaved}
        onExit={vi.fn()}
      />
    );

    const nickname = await screen.findByLabelText('Apodo');
    fireEvent.change(nickname, { target: { value: 'Nova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gato' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(nickname.disabled).toBe(true));
    expect(screen.getByRole('button', { name: 'Gato' }).disabled).toBe(true);
    expect(screen.getByRole('group', { name: 'Escala del héroe' }).disabled).toBe(true);
    fireEvent.change(nickname, { target: { value: 'Otra edición' } });

    resolveUpdate({
      profile: {
        ...initialProfile,
        nickname: 'Nova',
        avatarId: 'gato'
      }
    });
    await screen.findByText('¡Tu héroe quedó guardado!');
    expect(nickname.value).toBe('Nova');
    expect(onProfileSaved).toHaveBeenCalledWith(expect.objectContaining({
      nickname: 'Nova',
      avatarId: 'gato'
    }));
  });

  it('muestra el estado vacío sin crear accesorios cuando el inventario no tiene compras', async () => {
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    expect(await screen.findByText('No tienes accesorios adquiridos disponibles todavía.')).toBeTruthy();
    expect(api.getChildAccessories).toHaveBeenCalledOnce();
  });

  it('informa si el catálogo no está disponible y no inventa opciones', async () => {
    api.getChildAccessories.mockRejectedValueOnce(Object.assign(
      new Error('ACCESSORY_CATALOG_UNAVAILABLE'),
      { code: 'ACCESSORY_CATALOG_UNAVAILABLE', status: 503 }
    ));
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    expect(await screen.findByText('El catálogo de accesorios aún no está disponible.')).toBeTruthy();
    expect(screen.queryByText(/Vista previa de muestra/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hoja' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lazo rosa' })).toBeNull();
    fireEvent.change(await screen.findByLabelText('Apodo'), {
      target: { value: 'Nova' }
    });
    expect(screen.getByRole('button', { name: 'Guardar cambios' }).disabled).toBe(false);
  });

  it('permite mover Hoja sobre el avatar y guarda su posición', async () => {
    api.getChildAccessories.mockResolvedValueOnce({
      accessories: [{
        id: 'hoja',
        name: 'Hoja',
        compatibleAvatarIds: ['zorro']
      }]
    });
    api.updateChildProfilePersonalization.mockResolvedValueOnce({
      profile: {
        ...initialProfile,
        equippedAccessoryId: 'hoja',
        equippedAccessoryPosition: { x: 65, y: 70 }
      }
    });
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Hoja' }));
    const equippedAccessory = screen.getByRole('button', { name: 'Accesorio equipado: Hoja' });
    expect(equippedAccessory.closest('.child-hero-avatar')).toBeTruthy();
    expect(equippedAccessory.classList.contains('movable')).toBe(true);
    fireEvent.keyDown(equippedAccessory, { key: 'ArrowRight' });
    expect(equippedAccessory.style.left).toBe('52%');
    expect(equippedAccessory.style.top).toBe('25%');
    const avatarPreview = equippedAccessory.closest('.child-hero-avatar');
    vi.spyOn(avatarPreview, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 250,
      height: 250
    });
    fireEvent(equippedAccessory, new MouseEvent('pointerdown', {
      bubbles: true,
      clientX: 130,
      clientY: 57.5
    }));
    fireEvent(avatarPreview, new MouseEvent('pointermove', {
      bubbles: true,
      clientX: 162.5,
      clientY: 175
    }));
    fireEvent(avatarPreview, new MouseEvent('pointerup', { bubbles: true }));
    expect(equippedAccessory.style.left).toBe('65%');
    expect(equippedAccessory.style.top).toBe('70%');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await screen.findByText('¡Tu héroe quedó guardado!');
    expect(api.updateChildProfilePersonalization).toHaveBeenCalledWith({
      equippedAccessoryId: 'hoja',
      equippedAccessoryPosition: { x: 65, y: 70 }
    });
    expect(equippedAccessory.querySelector('img').getAttribute('src'))
      .toBe('/assets/accessories/wearables/green-leaf-shield.png');
  });

  it('coloca los accesorios de la carpeta frames detrás del avatar', async () => {
    api.getChildAccessories.mockResolvedValueOnce({
      accessories: [{
        id: 'cyber-security-emblem',
        name: 'Marco Ciberseguro',
        compatibleAvatarIds: ['zorro']
      }]
    });
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Marco Ciberseguro' }));
    const frame = screen.getByLabelText('Accesorio equipado: Marco Ciberseguro');

    expect(frame.classList.contains('frame')).toBe(true);
    expect(frame.classList.contains('fixed')).toBe(true);
    expect(frame.style.left).toBe('50%');
    expect(frame.style.top).toBe('50%');
    expect(frame.querySelector('img').getAttribute('src'))
      .toBe('/assets/accessories/frames/cyber-security-emblem.png');
  });

  it.each([
    ['blue-angel-wings', 'Alas de ángel azules', '/assets/accessories/wearables/blue-angel-wings.png'],
    ['purple-angel-wings', 'Alas de ángel moradas', '/assets/accessories/wearables/purple-angel-wings.png']
  ])('mantiene %s grandes detrás del avatar sin permitir moverlas', async (id, name, image) => {
    api.getChildAccessories.mockResolvedValueOnce({
      accessories: [{ id, name, compatibleAvatarIds: ['zorro'] }]
    });
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name }));
    const wings = screen.getByRole('img', { name: `Accesorio equipado: ${name}` });

    expect(wings.classList.contains('wings')).toBe(true);
    expect(wings.classList.contains('fixed')).toBe(true);
    expect(wings.style.left).toBe('50%');
    expect(wings.style.top).toBe('50%');
    expect(screen.queryByRole('button', { name: `Accesorio equipado: ${name}` })).toBeNull();
    expect(wings.querySelector('img').getAttribute('src')).toBe(image);
  });

  it.each([
    ['neon-pink-bow', 'Lazo rosa neón', '/assets/accessories/wearables/neon-pink-bow.png'],
    ['estrella', 'Estrella', '/assets/accessories/wearables/star-accessory.png']
  ])('permite mover %s sobre el avatar', async (id, name, image) => {
    api.getChildAccessories.mockResolvedValueOnce({
      accessories: [{ id, name, compatibleAvatarIds: ['zorro'] }]
    });
    render(<ChildHeroPage profile={initialProfile} onBack={vi.fn()} onExit={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name }));
    const equipped = screen.getByRole('button', { name: `Accesorio equipado: ${name}` });

    expect(equipped.classList.contains('movable')).toBe(true);
    expect(equipped.classList.contains('fixed')).toBe(false);
    expect(equipped.style.left).toBe('50%');
    expect(equipped.style.top).toBe('25%');
    expect(equipped.querySelector('img').getAttribute('src')).toBe(image);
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
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Ese accesorio no combina con el avatar elegido.'
    );
    expect(screen.getByRole('button', { name: 'Gato' }).getAttribute('aria-pressed')).toBe('true');
  });
});
