import { useCallback, useEffect, useState } from 'react';
import { Check, Sparkles, Store } from 'lucide-react';
import { getChildShop, redeemChildAccessory } from '../services/api.js';
import { getChildAccessoryImage } from './childAccessoryImages.js';
import './ChildShopPanel.css';

function normalizeShop(response) {
  if (
    !response ||
    !Number.isSafeInteger(response.gems) ||
    response.gems < 0 ||
    !Array.isArray(response.accessories)
  ) {
    throw new Error('SHOP_RESPONSE_INVALID');
  }

  const accessories = response.accessories.map(accessory => {
    if (
      !accessory ||
      typeof accessory.id !== 'string' ||
      typeof accessory.name !== 'string' ||
      !accessory.name.trim() ||
      !Number.isSafeInteger(accessory.priceGems) ||
      accessory.priceGems < 0 ||
      typeof accessory.owned !== 'boolean' ||
      typeof accessory.available !== 'boolean'
    ) {
      throw new Error('SHOP_RESPONSE_INVALID');
    }

    return {
      id: accessory.id,
      name: accessory.name.trim(),
      priceGems: accessory.priceGems,
      owned: accessory.owned,
      available: accessory.available
    };
  });

  return { gems: response.gems, accessories };
}

function normalizeReceipt(response, accessory) {
  if (
    !response ||
    response.accessoryId !== accessory.id ||
    response.chargedGems !== accessory.priceGems ||
    !Number.isSafeInteger(response.gems) ||
    response.gems < 0 ||
    !Array.isArray(response.ownedAccessoryIds) ||
    !response.ownedAccessoryIds.every(id => typeof id === 'string') ||
    !response.ownedAccessoryIds.includes(accessory.id)
  ) {
    throw new Error('REDEMPTION_RESPONSE_INVALID');
  }

  return response;
}

function getLoadErrorMessage(error) {
  if (error.code === 'ACCESSORY_CATALOG_UNAVAILABLE') {
    return 'El catálogo de accesorios aún no está disponible.';
  }
  if (error.status === 401 || error.status === 403) {
    return 'Tu sesión ya no está disponible. Ingresa nuevamente.';
  }
  return 'No pudimos cargar la tienda. Inténtalo nuevamente.';
}

function getRedemptionErrorMessage(error) {
  if (error.code === 'INSUFFICIENT_GEMS') {
    return 'No tienes gemas suficientes para este accesorio. Tu saldo no cambió.';
  }
  if (error.code === 'ACCESSORY_UNAVAILABLE') {
    return 'Este accesorio no está disponible por ahora. Tu saldo no cambió.';
  }
  if (error.code === 'ACCESSORY_ALREADY_OWNED') {
    return 'Este accesorio ya pertenece a tu inventario. Actualiza la tienda.';
  }
  if (error.code === 'REQUEST_ID_CONFLICT') {
    return 'No pudimos verificar esta solicitud. Cancélala y vuelve a intentarlo.';
  }
  if (error.code === 'ACCESSORY_NOT_FOUND') {
    return 'Este accesorio ya no está en el catálogo. Actualiza la tienda.';
  }
  return 'No pudimos confirmar el canje. Reintenta aquí para consultar el mismo comprobante sin cobrar dos veces.';
}

function createRequestId() {
  if (typeof globalThis.crypto?.randomUUID !== 'function') {
    throw new Error('REQUEST_ID_UNAVAILABLE');
  }
  return globalThis.crypto.randomUUID();
}

export default function ChildShopPanel({ active, onPurchased }) {
  const [shop, setShop] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [pendingRedemption, setPendingRedemption] = useState(null);
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [redemptionError, setRedemptionError] = useState('');
  const [message, setMessage] = useState('');

  const loadShop = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const currentShop = normalizeShop(await getChildShop());
      setShop(currentShop);
      return true;
    } catch (error) {
      setLoadError(getLoadErrorMessage(error));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) void loadShop();
  }, [active, loadShop]);

  const pendingAccessory = shop?.accessories.find(
    accessory => accessory.id === pendingRedemption?.accessoryId
  );

  function requestRedemption(accessory) {
    if (accessory.owned || !accessory.available || isRedeeming) return;
    try {
      setPendingRedemption({
        accessoryId: accessory.id,
        priceGems: accessory.priceGems,
        requestId: createRequestId()
      });
      setRedemptionError('');
      setMessage('');
    } catch {
      setRedemptionError('No pudimos preparar el canje. Actualiza tu navegador e inténtalo nuevamente.');
    }
  }

  async function confirmRedemption() {
    if (!pendingRedemption || !pendingAccessory || isRedeeming) return;

    setIsRedeeming(true);
    setRedemptionError('');
    setMessage('');
    try {
      const response = normalizeReceipt(
        await redeemChildAccessory({
          accessoryId: pendingRedemption.accessoryId,
          requestId: pendingRedemption.requestId
        }),
        {
          ...pendingAccessory,
          priceGems: pendingRedemption.priceGems
        }
      );
      const ownedAccessoryIds = new Set(response.ownedAccessoryIds);
      setShop(current => ({
        ...current,
        gems: response.gems,
        accessories: current.accessories.map(accessory => ({
          ...accessory,
          owned: ownedAccessoryIds.has(accessory.id)
        }))
      }));
      setPendingRedemption(null);
      setMessage(`¡Canje confirmado! ${pendingAccessory.name} ya está en tu inventario.`);
      await onPurchased?.();
      const refreshed = await loadShop();
      if (!refreshed) {
        setMessage(`¡Canje confirmado! ${pendingAccessory.name} ya está en tu inventario; no pudimos actualizar el catálogo.`);
      }
    } catch (error) {
      setRedemptionError(getRedemptionErrorMessage(error));
    } finally {
      setIsRedeeming(false);
    }
  }

  return (
    <section className="child-shop-panel" aria-labelledby="child-shop-title">
      <header className="child-shop-heading">
        <div>
          <span className="child-shop-eyebrow"><Store size={14} aria-hidden="true" /> TIENDA MÁGICA</span>
          <h2 id="child-shop-title">Accesorios para tu héroe</h2>
          <p>Previsualiza los accesorios y confirma el canje cuando estés listo.</p>
        </div>
        <div className="child-shop-balance" aria-label={`${shop?.gems ?? 0} gemas disponibles`}>
          <Sparkles size={20} aria-hidden="true" />
          <strong>{shop?.gems ?? '—'}</strong>
          <span>Gemas</span>
        </div>
      </header>

      {isLoading && !shop && (
        <p className="child-shop-status" role="status">Cargando la tienda…</p>
      )}
      {loadError && (
        <div className="child-shop-error" role="alert">
          <p>{loadError}</p>
          <button type="button" className="button button-secondary" onClick={() => void loadShop()}>
            Reintentar
          </button>
        </div>
      )}
      {shop && (
        <>
          {isLoading && <p className="child-shop-status" role="status">Actualizando catálogo y saldo…</p>}
          {message && <p className="child-shop-message" role="status">{message}</p>}
          <div className="child-shop-grid">
            {shop.accessories.map(accessory => {
              const image = getChildAccessoryImage(accessory.id);
              const insufficient = shop.gems < accessory.priceGems;
              let buttonLabel = 'Canjear';
              if (accessory.owned) buttonLabel = 'Adquirido';
              else if (!accessory.available) buttonLabel = 'No disponible';
              else if (insufficient) buttonLabel = 'Gemas insuficientes';

              return (
                <article className="child-shop-card" key={accessory.id}>
                  <div className="child-shop-preview">
                    {image ? (
                      <img src={image} alt={`Vista previa de ${accessory.name}`} />
                    ) : (
                      <Sparkles size={42} aria-hidden="true" />
                    )}
                  </div>
                  <h3>{accessory.name}</h3>
                  <p className="child-shop-price">{accessory.priceGems} gemas</p>
                  <p className={`child-shop-badge${accessory.owned ? ' is-owned' : ''}`}>
                    {accessory.owned
                      ? <><Check size={14} aria-hidden="true" /> Adquirido</>
                      : accessory.available ? 'Disponible' : 'No disponible'}
                  </p>
                  <button
                    className="button button-primary child-shop-buy"
                    type="button"
                    disabled={accessory.owned || !accessory.available || insufficient || isRedeeming}
                    onClick={() => requestRedemption(accessory)}
                  >
                    {buttonLabel}
                  </button>
                </article>
              );
            })}
          </div>
        </>
      )}

      {redemptionError && (!pendingRedemption || !pendingAccessory) && (
        <p className="child-shop-error-message" role="alert">{redemptionError}</p>
      )}

      {pendingRedemption && pendingAccessory && (
        <div className="child-shop-dialog-backdrop">
          <section
            className="child-shop-confirmation"
            role="dialog"
            aria-modal="true"
            aria-labelledby="child-shop-confirm-title"
          >
            <h3 id="child-shop-confirm-title">Confirmar canje</h3>
            <p>
              ¿Quieres canjear <strong>{pendingAccessory.name}</strong> por{' '}
              <strong>{pendingRedemption.priceGems} gemas</strong>?
            </p>
            {redemptionError && <p className="child-shop-error-message" role="alert">{redemptionError}</p>}
            <div className="child-shop-confirm-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={isRedeeming}
                onClick={() => {
                  setPendingRedemption(null);
                  setRedemptionError('');
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={isRedeeming}
                onClick={() => void confirmRedemption()}
              >
                {isRedeeming
                  ? 'Confirmando…'
                  : redemptionError ? 'Reintentar confirmación' : 'Confirmar canje'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
