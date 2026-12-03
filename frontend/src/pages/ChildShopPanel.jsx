import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Sparkles, Store } from 'lucide-react';
import {
  getChildRedemptionReceipt,
  getChildShop,
  redeemChildAccessory
} from '../services/api.js';
import { getChildAccessoryImage } from './childAccessoryImages.js';
import './ChildShopPanel.css';

const PENDING_REDEMPTION_PREFIX = 'ciberheroes:shop:pending:';
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const FINAL_REDEMPTION_REJECTIONS = new Map([
  ['ACCESSORY_NOT_FOUND', 404],
  ['ACCESSORY_UNAVAILABLE', 409],
  ['ACCESSORY_ALREADY_OWNED', 409],
  ['INSUFFICIENT_GEMS', 409],
  ['PRICE_CHANGED', 409]
]);

function getPendingStorageKey(profileId) {
  if (typeof profileId !== 'string' || !profileId) return null;
  return `${PENDING_REDEMPTION_PREFIX}${profileId}`;
}

function normalizePendingRedemption(value) {
  if (
    !value ||
    typeof value !== 'object' ||
    typeof value.accessoryId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(value.accessoryId) ||
    typeof value.requestId !== 'string' ||
    !REQUEST_ID_PATTERN.test(value.requestId) ||
    !Number.isSafeInteger(value.priceGems) ||
    value.priceGems < 0 ||
    typeof value.attempted !== 'boolean'
  ) {
    throw new Error('PENDING_REDEMPTION_INVALID');
  }
  return value;
}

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

function isReceipt(response) {
  return Boolean(response) &&
    typeof response.accessoryId === 'string' &&
    Number.isSafeInteger(response.chargedGems) &&
    response.chargedGems >= 0 &&
    Number.isSafeInteger(response.gems) &&
    response.gems >= 0 &&
    Array.isArray(response.ownedAccessoryIds) &&
    response.ownedAccessoryIds.every(id => typeof id === 'string') &&
    response.ownedAccessoryIds.includes(response.accessoryId);
}

function normalizeReceipt(response, pendingRedemption) {
  if (!isReceipt(response) || response.accessoryId !== pendingRedemption.accessoryId) {
    throw new Error('REDEMPTION_RESPONSE_INVALID');
  }

  return response;
}

function isRequestIdConflict(error) {
  return error.code === 'REQUEST_ID_CONFLICT' && error.status === 409;
}

function createRequestIdConflict() {
  return Object.assign(new Error('REQUEST_ID_CONFLICT'), {
    code: 'REQUEST_ID_CONFLICT',
    status: 409
  });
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

function getRedemptionErrorMessage(error, { conflictReleased = false } = {}) {
  if (conflictReleased) {
    return 'Esta solicitud ya no se puede completar, así que la cerramos sin cobrar de nuevo. Revisa tu saldo y tu inventario antes de iniciar otro canje.';
  }
  if (error.code === 'INSUFFICIENT_GEMS') {
    return 'No tienes gemas suficientes para este accesorio. Tu saldo no cambió.';
  }
  if (error.code === 'ACCESSORY_UNAVAILABLE') {
    return 'Este accesorio no está disponible por ahora. Tu saldo no cambió.';
  }
  if (error.code === 'ACCESSORY_ALREADY_OWNED') {
    return 'Este accesorio ya pertenece a tu inventario. No hubo otro cobro.';
  }
  if (error.code === 'REQUEST_ID_CONFLICT') {
    return 'No pudimos verificar esta solicitud. Conservamos su clave para comprobar el canje.';
  }
  if (error.code === 'ACCESSORY_NOT_FOUND') {
    return 'Este accesorio ya no está en el catálogo. No hubo cobro.';
  }
  if (error.code === 'PRICE_CHANGED') {
    return 'El precio cambió antes de completar el canje. No se descontaron gemas; actualiza la tienda y confirma nuevamente.';
  }
  return 'No pudimos confirmar el canje. Reintenta aquí para consultar el mismo comprobante sin cobrar dos veces.';
}

function createRequestId() {
  if (typeof globalThis.crypto?.randomUUID !== 'function') {
    throw new Error('REQUEST_ID_UNAVAILABLE');
  }
  return globalThis.crypto.randomUUID();
}

export default function ChildShopPanel(props) {
  return <ChildShopSession key={props.profileId} {...props} />;
}

function ChildShopSession({ active, profileId, onPurchased }) {
  const [shop, setShop] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [pendingRedemption, setPendingRedemption] = useState(null);
  const [pendingDialogOpen, setPendingDialogOpen] = useState(false);
  const [pendingLoaded, setPendingLoaded] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [redemptionError, setRedemptionError] = useState('');
  const [message, setMessage] = useState('');
  const [syncPending, setSyncPending] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const mounted = useRef(false);
  const shopRequest = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      shopRequest.current += 1;
    };
  }, []);

  useEffect(() => {
    setPendingRedemption(null);
    setPendingDialogOpen(false);
    setPendingLoaded(false);
    setStorageError('');
    const storageKey = getPendingStorageKey(profileId);
    if (!storageKey) {
      setStorageError('No pudimos identificar tu perfil para guardar el canje pendiente.');
      setPendingLoaded(true);
      return;
    }

    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        setPendingRedemption(normalizePendingRedemption(JSON.parse(saved)));
        setPendingDialogOpen(true);
      }
      setPendingLoaded(true);
    } catch {
      setStorageError('No pudimos recuperar tu canje pendiente. No inicies otro canje en este dispositivo.');
      setPendingLoaded(true);
    }
  }, [profileId]);

  const loadShop = useCallback(async () => {
    const request = ++shopRequest.current;
    setIsLoading(true);
    setLoadError('');
    try {
      const currentShop = normalizeShop(await getChildShop());
      if (request !== shopRequest.current) return false;
      setShop(currentShop);
      return true;
    } catch (error) {
      if (request === shopRequest.current) setLoadError(getLoadErrorMessage(error));
      return false;
    } finally {
      if (request === shopRequest.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) void loadShop();
  }, [active, loadShop]);

  const pendingAccessory = shop?.accessories.find(
    accessory => accessory.id === pendingRedemption?.accessoryId
  );
  const pendingAccessoryName = pendingAccessory?.name ?? pendingRedemption?.accessoryId;

  function persistPendingRedemption(redemption) {
    const storageKey = getPendingStorageKey(profileId);
    if (!storageKey) throw new Error('PENDING_REDEMPTION_STORAGE_UNAVAILABLE');
    window.localStorage.setItem(storageKey, JSON.stringify(redemption));
  }

  function clearResolvedRedemption(redemption) {
    const storageKey = getPendingStorageKey(profileId);
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey));
      if (saved && (saved.requestId !== redemption.requestId || saved.accessoryId !== redemption.accessoryId)) {
        throw new Error('PENDING_REDEMPTION_CHANGED');
      }
      window.localStorage.removeItem(storageKey);
    } catch {
      if (mounted.current) {
        setStorageError('No pudimos limpiar este canje. Recarga la tienda antes de iniciar otro.');
      }
    }
    if (mounted.current) {
      setPendingRedemption(null);
      setPendingDialogOpen(false);
    }
  }

  async function synchronizeShop() {
    setSyncPending(true);
    setIsSyncing(true);
    const [catalog, inventory] = await Promise.allSettled([
      loadShop(),
      Promise.resolve().then(() => onPurchased?.(() => mounted.current))
    ]);
    if (!mounted.current) return;
    setSyncPending(
      catalog.status !== 'fulfilled' || !catalog.value ||
      inventory.status !== 'fulfilled' || inventory.value === false
    );
    setIsSyncing(false);
  }

  function requestRedemption(accessory) {
    if (
      accessory.owned ||
      !accessory.available ||
      isRedeeming ||
      isLoading ||
      syncPending ||
      !pendingLoaded ||
      pendingRedemption ||
      storageError
    ) return;
    try {
      const redemption = {
        accessoryId: accessory.id,
        priceGems: accessory.priceGems,
        requestId: createRequestId(),
        attempted: false
      };
      persistPendingRedemption(redemption);
      setPendingRedemption(redemption);
      setPendingDialogOpen(true);
      setRedemptionError('');
      setMessage('');
    } catch {
      setRedemptionError('No pudimos guardar de forma segura el canje pendiente. No se realizó ningún cobro.');
    }
  }

  async function confirmRedemption() {
    if (!pendingRedemption || isRedeeming || storageError) return;

    setIsRedeeming(true);
    setRedemptionError('');
    setMessage('');
    let submitted = false;
    try {
      const attemptedRedemption = {
        ...pendingRedemption,
        attempted: true
      };
      persistPendingRedemption(attemptedRedemption);
      setPendingRedemption(attemptedRedemption);

      let rawReceipt;
      if (pendingRedemption.attempted) {
        try {
          rawReceipt = await getChildRedemptionReceipt(pendingRedemption.requestId);
        } catch (error) {
          if (error.code !== 'REDEMPTION_NOT_FOUND') throw error;
        }
        // Un comprobante válido de otro accesorio equivale al conflicto de clave del POST.
        if (isReceipt(rawReceipt) && rawReceipt.accessoryId !== pendingRedemption.accessoryId) {
          throw createRequestIdConflict();
        }
      }
      if (!rawReceipt) {
        if (!mounted.current) return;
        submitted = true;
        rawReceipt = await redeemChildAccessory({
          accessoryId: pendingRedemption.accessoryId,
          requestId: pendingRedemption.requestId,
          expectedPriceGems: pendingRedemption.priceGems
        });
      }
      const response = normalizeReceipt(rawReceipt, pendingRedemption);
      clearResolvedRedemption(pendingRedemption);
      if (!mounted.current) return;
      // El comprobante confirma el cobro, pero su saldo es histórico.
      setMessage(
        `¡Canje confirmado! ${pendingAccessoryName} ya está en tu inventario. Se cobraron ${response.chargedGems} gemas.`
      );
      await synchronizeShop();
    } catch (error) {
      const conflict = isRequestIdConflict(error);
      // La clave pertenece a otra operación: repetirla nunca cobrará esta solicitud.
      const conflictReleased = conflict && pendingRedemption.conflicted === true;
      const finalRejection = submitted && FINAL_REDEMPTION_REJECTIONS.has(error.code) &&
        FINAL_REDEMPTION_REJECTIONS.get(error.code) === error.status;
      if (conflictReleased || finalRejection) {
        clearResolvedRedemption(pendingRedemption);
        if (!mounted.current) return;
        await synchronizeShop();
      } else if (conflict && mounted.current) {
        const conflictedRedemption = {
          ...pendingRedemption,
          attempted: true,
          conflicted: true
        };
        setPendingRedemption(conflictedRedemption);
        try {
          persistPendingRedemption(conflictedRedemption);
        } catch {
          // El estado en memoria basta para cerrar la solicitud en el siguiente intento.
        }
      }
      if (mounted.current) {
        setRedemptionError(getRedemptionErrorMessage(error, { conflictReleased }));
      }
    } finally {
      if (mounted.current) setIsRedeeming(false);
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
        <div className="child-shop-balance" aria-label={
          shop && !syncPending ? `${shop.gems} gemas disponibles` : 'Saldo sin confirmar'
        }>
          <Sparkles size={20} aria-hidden="true" />
          <strong>{syncPending ? '—' : shop?.gems ?? '—'}</strong>
          <span>Gemas</span>
        </div>
      </header>

      {isLoading && !shop && (
        <p className="child-shop-status" role="status">Cargando la tienda…</p>
      )}
      {loadError && !syncPending && (
        <div className="child-shop-error" role="alert">
          <p>{loadError}</p>
          <button type="button" className="button button-secondary" disabled={isLoading || isRedeeming} onClick={() => void loadShop()}>
            Reintentar
          </button>
        </div>
      )}
      {message && <p className="child-shop-message" role="status">{message}</p>}
      {syncPending && (
        <div className="child-shop-error">
          <p role="status">Sincronización pendiente. El saldo y el inventario se confirmarán con el servidor.</p>
          <button
            type="button"
            className="button button-secondary"
            disabled={isSyncing || isRedeeming}
            onClick={() => void synchronizeShop()}
          >
            Reintentar sincronización
          </button>
        </div>
      )}
      {storageError && <p className="child-shop-error-message" role="alert">{storageError}</p>}
      {shop && (
        <>
          {isLoading && <p className="child-shop-status" role="status">Actualizando catálogo y saldo…</p>}
          <div className="child-shop-grid">
            {shop.accessories.map(accessory => {
              const image = getChildAccessoryImage(accessory.id);
              const insufficient = !syncPending && shop.gems < accessory.priceGems;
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
                    disabled={
                      accessory.owned ||
                      !accessory.available ||
                      insufficient ||
                      isRedeeming ||
                      isLoading ||
                      syncPending ||
                      !pendingLoaded ||
                      Boolean(pendingRedemption) ||
                      Boolean(storageError)
                    }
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

      {redemptionError && (!pendingRedemption || !pendingDialogOpen) && (
        <p className="child-shop-error-message" role="alert">{redemptionError}</p>
      )}

      {pendingRedemption && !pendingDialogOpen && (
        <button
          type="button"
          className="button button-secondary"
          onClick={() => setPendingDialogOpen(true)}
        >
          Recuperar canje pendiente
        </button>
      )}

      {pendingRedemption && pendingDialogOpen && (
        <div className="child-shop-dialog-backdrop">
          <section
            className="child-shop-confirmation"
            role="dialog"
            aria-modal="true"
            aria-labelledby="child-shop-confirm-title"
          >
            <h3 id="child-shop-confirm-title">Confirmar canje</h3>
            <p>
              {pendingRedemption.conflicted === true
                ? <>Comprobaremos una vez más la solicitud de <strong>{pendingAccessoryName}</strong>. Si el servidor confirma que no se puede completar, la cerraremos sin cobrar y actualizaremos tu saldo e inventario.</>
                : pendingRedemption.attempted
                ? <>Recuperaremos el comprobante de <strong>{pendingAccessoryName}</strong> o repetiremos la solicitud con la misma clave. El servidor informará las gemas cobradas.</>
                : <>¿Quieres canjear <strong>{pendingAccessoryName}</strong> por{' '}
                  <strong>{pendingRedemption.priceGems} gemas</strong>?</>}
            </p>
            {redemptionError && <p className="child-shop-error-message" role="alert">{redemptionError}</p>}
            <div className="child-shop-confirm-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={isRedeeming}
                onClick={() => {
                  if (pendingRedemption.attempted) {
                    setPendingDialogOpen(false);
                    setMessage('Conservamos el canje pendiente para recuperar su comprobante después.');
                  } else {
                    try {
                      window.localStorage.removeItem(getPendingStorageKey(profileId));
                    } catch {
                      setStorageError('No pudimos quitar la solicitud pendiente de este dispositivo.');
                      return;
                    }
                    setPendingRedemption(null);
                    setPendingDialogOpen(false);
                    setRedemptionError('');
                  }
                }}
              >
                {pendingRedemption.attempted ? 'Conservar y cerrar' : 'Cancelar'}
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
