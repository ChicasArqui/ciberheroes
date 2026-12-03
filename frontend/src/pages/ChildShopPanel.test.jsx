// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ChildShopPanel from './ChildShopPanel.jsx';
import * as api from '../services/api.js';

vi.mock('../services/api.js', () => ({
  getChildRedemptionReceipt: vi.fn(),
  getChildShop: vi.fn(),
  redeemChildAccessory: vi.fn()
}));

const initialShop = {
  gems: 20,
  accessories: [{
    id: 'hoja',
    name: 'Hoja',
    priceGems: 15,
    owned: false,
    available: true
  }]
};
const confirmedShop = {
  gems: 5,
  accessories: [{
    id: 'hoja',
    name: 'Hoja',
    priceGems: 15,
    owned: true,
    available: true
  }]
};
const receipt = {
  accessoryId: 'hoja',
  chargedGems: 15,
  gems: 5,
  ownedAccessoryIds: ['hoja']
};

beforeEach(() => {
  vi.resetAllMocks();
  window.localStorage.clear();
  vi.stubGlobal('crypto', { randomUUID: () => 'request-123' });
  api.getChildShop.mockResolvedValue(initialShop);
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('tienda de accesorios infantiles', () => {
  it('muestra los productos de tienda con su imagen y precio, sin emblemas de trofeos', async () => {
    const products = [
      ['hoja', 'Hoja', 15, '/assets/accessories/wearables/green-leaf-shield.png'],
      ['estrella', 'Estrella', 30, '/assets/accessories/wearables/star-accessory.png'],
      ['escudo', 'Escudo', 55, '/assets/accessories/emblems/blue-lock-shield.png'],
      ['golden-sparkles', 'Destellos dorados', 15, '/assets/accessories/effects/golden-sparkles.png'],
      ['pink-hearts', 'Corazones rosados', 15, '/assets/accessories/effects/pink-hearts.png'],
      ['yellow-lightning', 'Rayo amarillo', 15, '/assets/accessories/effects/yellow-lightning.png'],
      ['cyber-security-emblem', 'Marco Ciberseguro', 55, '/assets/accessories/frames/cyber-security-emblem.png'],
      ['blue-angel-wings', 'Alas de ángel azules', 30, '/assets/accessories/wearables/blue-angel-wings.png'],
      ['neon-pink-bow', 'Lazo rosa neón', 30, '/assets/accessories/wearables/neon-pink-bow.png'],
      ['purple-angel-wings', 'Alas de ángel moradas', 30, '/assets/accessories/wearables/purple-angel-wings.png']
    ];
    api.getChildShop.mockResolvedValue({
      gems: 500,
      accessories: products.map(([id, name, priceGems]) => ({
        id,
        name,
        priceGems,
        owned: false,
        available: true
      }))
    });
    render(<ChildShopPanel active profileId="profile-1" onPurchased={vi.fn()} />);

    expect(await screen.findByRole('heading', { name: 'Accesorios para tu héroe' })).toBeTruthy();
    expect(document.querySelectorAll('.child-shop-card')).toHaveLength(10);
    for (const [, name, priceGems, image] of products) {
      expect(screen.getByRole('img', { name: `Vista previa de ${name}` }).getAttribute('src'))
        .toBe(image);
      const card = screen.getByRole('heading', { name }).closest('.child-shop-card');
      expect(within(card).getByText(`${priceGems} gemas`, { exact: true })).toBeTruthy();
    }
  });

  it('previsualiza y descarta la confirmación sin cambiar saldo ni inventario', async () => {
    render(<ChildShopPanel active profileId="profile-1" onPurchased={vi.fn()} />);

    expect(await screen.findByRole('heading', { name: 'Accesorios para tu héroe' })).toBeTruthy();
    expect(screen.getByText('20', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Vista previa de Hoja' }).getAttribute('src'))
      .toBe('/assets/accessories/wearables/green-leaf-shield.png');

    fireEvent.click(screen.getByRole('button', { name: 'Canjear' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(api.redeemChildAccessory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('20', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Canjear' }).disabled).toBe(false);
  });

  it('envía el precio confirmado junto a la clave y actualiza datos tras confirmar', async () => {
    const onPurchased = vi.fn();
    api.getChildShop
      .mockResolvedValueOnce(initialShop)
      .mockResolvedValueOnce(confirmedShop);
    api.redeemChildAccessory.mockResolvedValue(receipt);
    render(<ChildShopPanel active profileId="profile-1" onPurchased={onPurchased} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Canjear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));

    expect(await screen.findByText('¡Canje confirmado! Hoja ya está en tu inventario. Se cobraron 15 gemas.'))
      .toBeTruthy();
    expect(api.redeemChildAccessory).toHaveBeenCalledWith({
      accessoryId: 'hoja',
      requestId: 'request-123',
      expectedPriceGems: 15
    });
    expect(api.getChildShop).toHaveBeenCalledTimes(2);
    expect(onPurchased).toHaveBeenCalledOnce();
    expect(screen.getByText('5', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Adquirido' }).disabled).toBe(true);
  });

  it('conserva la misma clave al reintentar un resultado incierto y bloquea doble envío', async () => {
    let resolveRedemption;
    api.getChildShop
      .mockResolvedValueOnce(initialShop)
      .mockResolvedValueOnce(confirmedShop);
    api.redeemChildAccessory.mockRejectedValueOnce(new Error('network error'))
      .mockImplementationOnce(() => new Promise(resolve => {
        resolveRedemption = resolve;
      }));
    render(<ChildShopPanel active profileId="profile-1" onPurchased={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Canjear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('20', { selector: 'strong' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar confirmación' }));
    const confirmingButton = screen.getByRole('button', { name: 'Confirmando…' });
    expect(confirmingButton.disabled).toBe(true);
    fireEvent.click(confirmingButton);
    await waitFor(() => expect(api.redeemChildAccessory).toHaveBeenCalledTimes(2));
    expect(api.redeemChildAccessory).toHaveBeenCalledTimes(2);
    expect(api.redeemChildAccessory.mock.calls[0][0])
      .toEqual(api.redeemChildAccessory.mock.calls[1][0]);

    resolveRedemption(receipt);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('5', { selector: 'strong' })).toBeTruthy();
    });
  });

  it('recupera el comprobante guardado después de desmontar y no compara el cobro con el precio anterior', async () => {
    api.redeemChildAccessory.mockRejectedValueOnce(new Error('network error'));
    const firstRender = render(
      <ChildShopPanel active profileId="profile-1" onPurchased={vi.fn()} />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Canjear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    firstRender.unmount();

    api.getChildRedemptionReceipt.mockResolvedValue({
      ...receipt,
      chargedGems: 30,
      gems: 0
    });
    api.getChildShop
      .mockResolvedValueOnce(initialShop)
      .mockResolvedValueOnce({
        ...confirmedShop,
        gems: 0
      });
    render(<ChildShopPanel active profileId="profile-1" onPurchased={vi.fn()} />);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));

    expect(await screen.findByText(
      '¡Canje confirmado! Hoja ya está en tu inventario. Se cobraron 30 gemas.'
    )).toBeTruthy();
    expect(api.getChildRedemptionReceipt).toHaveBeenCalledWith('request-123');
    expect(api.redeemChildAccessory).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('ciberheroes:shop:pending:profile-1')).toBeNull();
  });

  it('descarta el canje pendiente sin cobro y actualiza el precio cuando este cambió', async () => {
    api.getChildShop
      .mockResolvedValueOnce(initialShop)
      .mockResolvedValueOnce({
        ...initialShop,
        accessories: [{ ...initialShop.accessories[0], priceGems: 30 }]
      });
    api.redeemChildAccessory.mockRejectedValueOnce(Object.assign(
      new Error('PRICE_CHANGED'),
      { code: 'PRICE_CHANGED', status: 409 }
    ));
    render(<ChildShopPanel active profileId="profile-1" onPurchased={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Canjear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'El precio cambió antes de completar el canje. No se descontaron gemas; actualiza la tienda y confirma nuevamente.'
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('30 gemas', { exact: true })).toBeTruthy();
    expect(window.localStorage.getItem('ciberheroes:shop:pending:profile-1')).toBeNull();
  });
});
