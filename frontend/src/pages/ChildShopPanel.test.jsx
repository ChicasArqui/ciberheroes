// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

function storeAttempt(profileId, requestId = 'request-123') {
  const key = `ciberheroes:shop:pending:${profileId}`;
  localStorage.setItem(key, JSON.stringify({
    accessoryId: 'hoja', priceGems: 15, requestId, attempted: true
  }));
  return key;
}

function createApiError(code, status) {
  return Object.assign(new Error(code), { code, status });
}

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

  it('recupera el comprobante al precio confirmado aunque cambie el precio del catálogo', async () => {
    api.redeemChildAccessory.mockRejectedValueOnce(new Error('network error'));
    const firstRender = render(
      <ChildShopPanel active profileId="profile-1" onPurchased={vi.fn()} />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Canjear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    firstRender.unmount();

    api.getChildRedemptionReceipt.mockResolvedValue(receipt);
    api.getChildShop.mockResolvedValue({
      ...confirmedShop,
      accessories: [{ ...confirmedShop.accessories[0], priceGems: 30 }]
    });
    render(<ChildShopPanel active profileId="profile-1" onPurchased={vi.fn()} />);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));

    expect(await screen.findByText(
      '¡Canje confirmado! Hoja ya está en tu inventario. Se cobraron 15 gemas.'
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

  it('recupera un comprobante después de recargar aunque el catálogo falle, y sincroniza sin otro POST', async () => {
    const key = storeAttempt('profile-1');
    const onPurchased = vi.fn().mockResolvedValue(true);
    const unavailable = Object.assign(new Error('Sin catálogo'), { code: 'ACCESSORY_CATALOG_UNAVAILABLE' });
    api.getChildShop.mockRejectedValueOnce(unavailable).mockRejectedValueOnce(unavailable)
      .mockResolvedValue(confirmedShop);
    api.getChildRedemptionReceipt.mockResolvedValue(receipt);
    render(<ChildShopPanel active profileId="profile-1" onPurchased={onPurchased} />);

    expect(await screen.findByText('El catálogo de accesorios aún no está disponible.')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar canje' }));

    expect(await screen.findByText(/Canje confirmado.*Se cobraron 15 gemas/)).toBeTruthy();
    expect(await screen.findByText(/Sincronización pendiente/)).toBeTruthy();
    expect(localStorage.getItem(key)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar sincronización' }));
    expect(await screen.findByLabelText('5 gemas disponibles')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Adquirido' }).disabled).toBe(true);
    expect(onPurchased).toHaveBeenCalledTimes(2);
    expect(api.getChildRedemptionReceipt).toHaveBeenCalledOnce();
    expect(api.redeemChildAccessory).not.toHaveBeenCalled();
  });

  it('oculta el saldo desactualizado si un comprobante histórico no puede sincronizarse', async () => {
    storeAttempt('profile-1');
    api.getChildRedemptionReceipt.mockResolvedValue(receipt);
    api.getChildShop.mockResolvedValueOnce({ ...confirmedShop, gems: 70 })
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValue({ ...confirmedShop, gems: 65 });
    render(<ChildShopPanel active profileId="profile-1" />);

    expect(await screen.findByLabelText('70 gemas disponibles')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByText(/Sincronización pendiente/)).toBeTruthy();
    expect(screen.queryByLabelText('5 gemas disponibles')).toBeNull();
    expect(screen.queryByLabelText('70 gemas disponibles')).toBeNull();
    expect(screen.queryByLabelText('0 gemas disponibles')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar sincronización' }));
    expect(await screen.findByLabelText('65 gemas disponibles')).toBeTruthy();
    expect(api.redeemChildAccessory).not.toHaveBeenCalled();
  });

  it('cierra solo la solicitud ya adquirida y permite otro canje después de recargar', async () => {
    const key = storeAttempt('profile-1');
    const otherKey = storeAttempt('profile-2', 'other-request');
    const otherPending = localStorage.getItem(otherKey);
    const star = { id: 'estrella', name: 'Estrella', priceGems: 30, owned: false, available: true };
    api.getChildShop.mockResolvedValue({
      gems: 40, accessories: [...confirmedShop.accessories, star]
    });
    api.getChildRedemptionReceipt.mockRejectedValueOnce(Object.assign(
      new Error('REDEMPTION_NOT_FOUND'), { code: 'REDEMPTION_NOT_FOUND', status: 404 }
    ));
    api.redeemChildAccessory.mockRejectedValueOnce(Object.assign(
      new Error('ACCESSORY_ALREADY_OWNED'), { code: 'ACCESSORY_ALREADY_OWNED', status: 409 }
    ));
    const first = render(<ChildShopPanel active profileId="profile-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByText(/ya pertenece a tu inventario/)).toBeTruthy();
    expect(api.getChildRedemptionReceipt).toHaveBeenCalledWith('request-123');
    expect(api.redeemChildAccessory).toHaveBeenCalledWith({
      accessoryId: 'hoja', requestId: 'request-123', expectedPriceGems: 15
    });
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(otherKey)).toBe(otherPending);
    first.unmount();

    vi.stubGlobal('crypto', { randomUUID: () => 'next-request' });
    const second = render(<ChildShopPanel active profileId="profile-1" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Canjear' }));
    expect(within(screen.getByRole('dialog')).getByText('Estrella')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(key)).requestId).toBe('next-request');

    second.rerender(<ChildShopPanel active profileId="profile-2" />);
    expect(await within(screen.getByRole('dialog')).findByText('Hoja')).toBeTruthy();
    expect(localStorage.getItem(otherKey)).toBe(otherPending);
  });

  it('permite recuperar el inventario si falla su lectura después del canje', async () => {
    const onPurchased = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    api.getChildShop.mockResolvedValueOnce(initialShop).mockResolvedValue(confirmedShop);
    api.redeemChildAccessory.mockResolvedValue(receipt);
    render(<ChildShopPanel active profileId="profile-1" onPurchased={onPurchased} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Canjear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reintentar sincronización' }).disabled).toBe(false));
    expect(screen.getByText(/Canje confirmado/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar sincronización' }));
    expect(await screen.findByLabelText('5 gemas disponibles')).toBeTruthy();
    expect(onPurchased).toHaveBeenCalledTimes(2);
    expect(api.redeemChildAccessory).toHaveBeenCalledOnce();
  });

  it.each([
    ['ACCESSORY_NOT_FOUND', 404, /ya no está en el catálogo/],
    ['ACCESSORY_UNAVAILABLE', 409, /no está disponible por ahora/],
    ['INSUFFICIENT_GEMS', 409, /No tienes gemas suficientes/]
  ])('resuelve %s sin cobrar y permite otro canje tras recargar', async (code, status, message) => {
    const key = storeAttempt('profile-1');
    const otherKey = storeAttempt('profile-2', 'other-request');
    const otherPending = localStorage.getItem(otherKey);
    const onPurchased = vi.fn().mockResolvedValue(true);
    const star = { id: 'estrella', name: 'Estrella', priceGems: 30, owned: false, available: true };
    const refreshedShop = { gems: 40, accessories: [star] };
    api.getChildShop.mockResolvedValueOnce(initialShop).mockResolvedValue(refreshedShop);
    api.getChildRedemptionReceipt.mockRejectedValueOnce(Object.assign(
      new Error('REDEMPTION_NOT_FOUND'), { code: 'REDEMPTION_NOT_FOUND', status: 404 }
    ));
    api.redeemChildAccessory.mockRejectedValueOnce(Object.assign(new Error(code), { code, status }));
    const first = render(<ChildShopPanel active profileId="profile-1" onPurchased={onPurchased} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(api.redeemChildAccessory).toHaveBeenCalledExactlyOnceWith({
      accessoryId: 'hoja', requestId: 'request-123', expectedPriceGems: 15
    });
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(otherKey)).toBe(otherPending);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByLabelText('40 gemas disponibles')).toBeTruthy();
    expect(onPurchased).toHaveBeenCalledOnce();
    first.unmount();

    vi.stubGlobal('crypto', { randomUUID: () => 'next-request' });
    api.redeemChildAccessory.mockResolvedValueOnce({
      accessoryId: 'estrella', chargedGems: 30, gems: 10, ownedAccessoryIds: ['estrella']
    });
    const second = render(<ChildShopPanel active profileId="profile-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Canjear' }));
    api.getChildShop.mockResolvedValue({ gems: 10, accessories: [{ ...star, owned: true }] });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByLabelText('10 gemas disponibles')).toBeTruthy();
    expect(api.redeemChildAccessory).toHaveBeenLastCalledWith({
      accessoryId: 'estrella', requestId: 'next-request', expectedPriceGems: 30
    });
    expect(api.redeemChildAccessory).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(key)).toBeNull();

    second.rerender(<ChildShopPanel active profileId="profile-2" />);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(localStorage.getItem(otherKey)).toBe(otherPending);
  });

  it('conserva la solicitud si la clave de canje está en conflicto', async () => {
    const key = storeAttempt('profile-1');
    api.getChildRedemptionReceipt.mockRejectedValueOnce(Object.assign(
      new Error('REDEMPTION_NOT_FOUND'), { code: 'REDEMPTION_NOT_FOUND', status: 404 }
    ));
    api.redeemChildAccessory.mockRejectedValueOnce(Object.assign(
      new Error('REQUEST_ID_CONFLICT'), { code: 'REQUEST_ID_CONFLICT', status: 409 }
    ));
    render(<ChildShopPanel active profileId="profile-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByRole('button', { name: 'Reintentar confirmación' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(key)).requestId).toBe('request-123');
  });

  it.each([
    ['el comprobante guardado pertenece a otro accesorio', () => {
      api.getChildRedemptionReceipt.mockResolvedValueOnce({
        accessoryId: 'estrella', chargedGems: 30, gems: 0, ownedAccessoryIds: ['estrella']
      });
    }, 1],
    ['el comprobante guardado tiene otro precio confirmado', () => {
      api.getChildRedemptionReceipt.mockResolvedValueOnce({ ...receipt, chargedGems: 30, gems: 0 });
    }, 1],
    ['la consulta del comprobante repite el conflicto', () => {
      api.getChildRedemptionReceipt.mockRejectedValueOnce(createApiError('REQUEST_ID_CONFLICT', 409));
    }, 1],
    ['el reenvío con la misma clave repite el conflicto', () => {
      api.getChildRedemptionReceipt.mockRejectedValueOnce(createApiError('REDEMPTION_NOT_FOUND', 404));
      api.redeemChildAccessory.mockRejectedValueOnce(createApiError('REQUEST_ID_CONFLICT', 409));
    }, 2]
  ])('cierra un conflicto de clave persistente tras recargar si %s', async (_, arrangeRetry, submissions) => {
    const key = storeAttempt('profile-1');
    const otherKey = storeAttempt('profile-2', 'other-request');
    const otherPending = localStorage.getItem(otherKey);
    const onPurchased = vi.fn().mockResolvedValue(true);
    api.getChildRedemptionReceipt.mockRejectedValueOnce(createApiError('REDEMPTION_NOT_FOUND', 404));
    api.redeemChildAccessory.mockRejectedValueOnce(createApiError('REQUEST_ID_CONFLICT', 409));
    const first = render(<ChildShopPanel active profileId="profile-1" onPurchased={onPurchased} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByRole('button', { name: 'Reintentar confirmación' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(key))).toMatchObject({
      requestId: 'request-123', conflicted: true
    });
    expect(onPurchased).not.toHaveBeenCalled();
    first.unmount();

    arrangeRetry();
    api.getChildShop.mockResolvedValue({ ...initialShop, gems: 40 });
    render(<ChildShopPanel active profileId="profile-1" onPurchased={onPurchased} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar canje' }));

    expect(await screen.findByText(/la cerramos sin cobrar de nuevo/)).toBeTruthy();
    expect(screen.queryByText(/¡Canje confirmado!/)).toBeNull();
    expect(api.redeemChildAccessory).toHaveBeenCalledTimes(submissions);
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(otherKey)).toBe(otherPending);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByLabelText('40 gemas disponibles')).toBeTruthy();
    expect(onPurchased).toHaveBeenCalledOnce();

    vi.stubGlobal('crypto', { randomUUID: () => 'next-request' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Canjear' }).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Canjear' }));
    expect(JSON.parse(localStorage.getItem(key))).toEqual({
      accessoryId: 'hoja', priceGems: 15, requestId: 'next-request', attempted: false
    });
  });

  it('conserva una solicitud en conflicto si el servidor no vuelve a confirmarlo', async () => {
    const key = 'ciberheroes:shop:pending:profile-1';
    const pending = JSON.stringify({
      accessoryId: 'hoja', priceGems: 15, requestId: 'request-123', attempted: true, conflicted: true
    });
    localStorage.setItem(key, pending);
    const onPurchased = vi.fn().mockResolvedValue(true);
    api.getChildRedemptionReceipt.mockRejectedValueOnce(createApiError('SHOP_SERVICE_UNAVAILABLE', 503));
    render(<ChildShopPanel active profileId="profile-1" onPurchased={onPurchased} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar canje' }));
    expect(await screen.findByRole('button', { name: 'Reintentar confirmación' })).toBeTruthy();
    expect(localStorage.getItem(key)).toBe(pending);
    expect(api.redeemChildAccessory).not.toHaveBeenCalled();
    expect(onPurchased).not.toHaveBeenCalled();
  });

  it('no reenvía una solicitud antigua si la consulta del recibo termina después de cambiar de perfil', async () => {
    const firstKey = storeAttempt('profile-1');
    const otherKey = storeAttempt('profile-2', 'other-request');
    let rejectReceipt;
    api.getChildRedemptionReceipt.mockImplementation(() => new Promise((_, reject) => {
      rejectReceipt = reject;
    }));
    const view = render(<ChildShopPanel active profileId="profile-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar canje' }));
    await waitFor(() => expect(api.getChildRedemptionReceipt).toHaveBeenCalledWith('request-123'));

    view.rerender(<ChildShopPanel active profileId="profile-2" />);
    await act(async () => rejectReceipt(Object.assign(
      new Error('REDEMPTION_NOT_FOUND'), { code: 'REDEMPTION_NOT_FOUND', status: 404 }
    )));
    expect(api.redeemChildAccessory).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(firstKey)).requestId).toBe('request-123');
    expect(JSON.parse(localStorage.getItem(otherKey)).requestId).toBe('other-request');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
