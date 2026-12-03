import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Compass,
  House,
  LogOut,
  RotateCcw,
  Save,
  ShieldCheck,
  Shirt,
  Sparkles,
  Store,
  Trophy,
  Users
} from 'lucide-react';
import Brand from '../components/Brand.jsx';
import ChildShopPanel from './ChildShopPanel.jsx';
import {
  getChildAccessoryImage,
  getChildAccessoryPlacement
} from './childAccessoryImages.js';
import {
  getChildAccessories,
  getChildProfile,
  updateChildProfilePersonalization
} from '../services/api.js';
import './ChildHeroPage.css';

const AVATARS = [
  { id: 'zorro', label: 'Zorro' },
  { id: 'gato', label: 'Gato' },
  { id: 'perro', label: 'Perro' },
  { id: 'conejo', label: 'Conejo' },
  { id: 'pinguino', label: 'Pingüino' },
  { id: 'buho', label: 'Búho' },
  { id: 'mapache', label: 'Mapache' },
  { id: 'koala', label: 'Koala' },
  { id: 'leon', label: 'León' }
];
const SCALES = [
  { value: 0.8, label: 'Chico' },
  { value: 1, label: 'Normal' },
  { value: 1.2, label: 'Grande' }
];
const AVATAR_IDS = new Set(AVATARS.map(({ id }) => id));
const SCALE_VALUES = new Set(SCALES.map(({ value }) => value));
const DEFAULT_ACCESSORY_POSITION = Object.freeze({ x: 50, y: 25 });
const ACCESSORY_POSITION_BOUNDS = Object.freeze({ min: 5, max: 95 });
const ACCESSORY_POSITION_STEP = 2;

function clampAccessoryPosition(value) {
  return Math.min(
    ACCESSORY_POSITION_BOUNDS.max,
    Math.max(ACCESSORY_POSITION_BOUNDS.min, Math.round(value * 10) / 10)
  );
}

function normalizeProfile(profile) {
  if (
    !profile ||
    typeof profile.id !== 'string' ||
    typeof profile.nickname !== 'string' ||
    !AVATAR_IDS.has(profile.avatarId)
  ) {
    throw new Error('La respuesta del perfil no tiene el formato esperado.');
  }

  const scale = profile.scale === undefined ? 1 : profile.scale;
  const equippedAccessoryId = profile.equippedAccessoryId === undefined
    ? null
    : profile.equippedAccessoryId;
  const equippedAccessoryPosition = profile.equippedAccessoryPosition ?? DEFAULT_ACCESSORY_POSITION;
  if (
    !SCALE_VALUES.has(scale) ||
    (equippedAccessoryId !== null && typeof equippedAccessoryId !== 'string') ||
    !equippedAccessoryPosition ||
    !Number.isFinite(equippedAccessoryPosition.x) ||
    !Number.isFinite(equippedAccessoryPosition.y) ||
    equippedAccessoryPosition.x < ACCESSORY_POSITION_BOUNDS.min ||
    equippedAccessoryPosition.x > ACCESSORY_POSITION_BOUNDS.max ||
    equippedAccessoryPosition.y < ACCESSORY_POSITION_BOUNDS.min ||
    equippedAccessoryPosition.y > ACCESSORY_POSITION_BOUNDS.max
  ) {
    throw new Error('La respuesta del perfil no tiene el formato esperado.');
  }

  return {
    id: profile.id,
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    scale,
    equippedAccessoryId,
    equippedAccessoryPosition: {
      x: equippedAccessoryPosition.x,
      y: equippedAccessoryPosition.y
    }
  };
}

function normalizeAccessories(accessories) {
  if (!Array.isArray(accessories)) {
    throw new Error('La respuesta de accesorios no tiene el formato esperado.');
  }

  return accessories.map((accessory) => {
    if (
      !accessory ||
      typeof accessory.id !== 'string' ||
      !Array.isArray(accessory.compatibleAvatarIds) ||
      !accessory.compatibleAvatarIds.every((id) => typeof id === 'string')
    ) {
      throw new Error('La respuesta de accesorios no tiene el formato esperado.');
    }

    return {
      id: accessory.id,
      name: typeof accessory.name === 'string' && accessory.name.trim()
        ? accessory.name.trim()
        : accessory.id,
      compatibleAvatarIds: accessory.compatibleAvatarIds
    };
  });
}

function getErrorMessage(error) {
  if (error.code === 'NICKNAME_ALREADY_EXISTS') {
    return 'Ese apodo ya está en uso en tu familia. Prueba con otro.';
  }
  if (error.code === 'ACCESSORY_NOT_OWNED') {
    return 'Ese accesorio no pertenece a tu perfil. Actualiza la página e inténtalo de nuevo.';
  }
  if (error.code === 'INCOMPATIBLE_ACCESSORY') {
    return 'Ese accesorio no combina con el avatar elegido. Desequípalo o elige otro avatar.';
  }
  if (error.code === 'ACCESSORY_CATALOG_UNAVAILABLE') {
    return 'El catálogo de accesorios aún no está disponible. Tu selección se conserva.';
  }
  if (error.status === 401 || error.status === 403) {
    return 'Tu sesión ya no está disponible. Cierra sesión e ingresa nuevamente.';
  }
  if (error.code === 'INVALID_INPUT') {
    return 'Revisa los datos seleccionados e inténtalo nuevamente.';
  }
  return 'No pudimos guardar los cambios. Tu vista previa se conserva; inténtalo otra vez.';
}

function ChildHeroDashboard({
  profile,
  nickname = profile.nickname,
  avatarId = profile.avatarId,
  modules = [],
  onBack,
  onChangeProfile,
  onExit,
  activePanel = 'hero',
  shopAvailable = false,
  onOpenHero = () => {},
  onOpenShop = () => {},
  children
}) {
  const displayName = nickname.trim() || 'Tu héroe';
  const avatarSrc = `/assets/avatars/${avatarId}.png`;
  const levels = modules.flatMap((module) => module.levels ?? []);
  const completedLevels = levels.filter((level) => level.state === 'COMPLETED').length;
  const progressPercentage = levels.length
    ? Math.round((completedLevels / levels.length) * 100)
    : 0;

  return (
    <div className="child-hero-dashboard">
      <aside className="child-hero-sidebar">
        <div className="child-hero-brand">
          <Brand onHome={onBack} />
          <small>⭐ Espacio del Héroe ⭐</small>
        </div>

        <div className="child-hero-sidebar-profile">
          <span className="child-hero-sidebar-avatar">
            <img src={avatarSrc} alt="" />
          </span>
          <span className="child-hero-sidebar-name">
            <strong>{displayName}</strong>
            <small><Sparkles size={11} aria-hidden="true" /> CiberHéroe</small>
          </span>
        </div>

        <nav className="child-hero-navigation" aria-label="Navegación del espacio del héroe">
          <button type="button" className="child-hero-nav-item" onClick={onBack}>
            <span className="child-hero-nav-icon child-hero-nav-icon-1"><House size={18} aria-hidden="true" /></span>
            <span>1. Inicio</span>
          </button>
          <button type="button" className="child-hero-nav-item" onClick={onBack}>
            <span className="child-hero-nav-icon child-hero-nav-icon-2"><Compass size={18} aria-hidden="true" /></span>
            <span>2. Mapa</span>
          </button>
          <button
            type="button"
            className={`child-hero-nav-item${activePanel === 'hero' ? ' active' : ''}`}
            aria-current={activePanel === 'hero' ? 'page' : undefined}
            onClick={onOpenHero}
          >
            <span className="child-hero-nav-icon child-hero-nav-icon-3"><Shirt size={18} aria-hidden="true" /></span>
            <span>3. Mi Héroe</span>
          </button>
          <button
            type="button"
            className={`child-hero-nav-item${activePanel === 'shop' ? ' active' : ''}`}
            aria-current={activePanel === 'shop' ? 'page' : undefined}
            disabled={!shopAvailable}
            onClick={onOpenShop}
            title={!shopAvailable ? 'La tienda requiere una sesión infantil activa.' : undefined}
          >
            <span className="child-hero-nav-icon child-hero-nav-icon-4"><Store size={18} aria-hidden="true" /></span>
            <span>4. Tienda Mágica</span>
          </button>
          <button
            type="button"
            className="child-hero-nav-item"
            disabled
            title="Esta sección todavía no está disponible"
          >
            <span className="child-hero-nav-icon child-hero-nav-icon-5"><Trophy size={18} aria-hidden="true" /></span>
            <span>5. Sala de Trofeos</span>
          </button>
        </nav>

        <div className="child-hero-sidebar-bottom">
          <section className="child-hero-sidebar-progress" aria-label="Progreso de seguridad">
            <div className="child-hero-sidebar-progress-label">
              <strong>Escudo CiberSeguro</strong>
              <span>{progressPercentage}%</span>
            </div>
            <div
              className="child-hero-sidebar-progress-track"
              role="progressbar"
              aria-label="Escudo CiberSeguro"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPercentage}
            >
              <span style={{ width: `${progressPercentage}%` }} />
            </div>
          </section>
          <div className="child-hero-sidebar-actions">
            <button type="button" onClick={onChangeProfile}>
              <Users aria-hidden="true" />
              Cambiar Perfil
            </button>
            <button
              className="child-hero-sidebar-logout"
              type="button"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              onClick={onExit}
            >
              <LogOut aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      <div className="child-hero-main">
        <header className="child-hero-topbar">
          <div className="child-hero-topbar-title">
            <Sparkles size={20} aria-hidden="true" />
            <h1>{activePanel === 'shop' ? 'Tienda Mágica' : 'Vestidor & Podio de Personalización'}</h1>
          </div>
          <div className="child-hero-topbar-actions">
            <button type="button" className="child-hero-back-top" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden="true" /> Aventuras
            </button>
            {shopAvailable && (
              <button
                type="button"
                className="child-hero-mobile-shop"
                aria-label={activePanel === 'shop' ? 'Volver a Mi Héroe' : 'Abrir Tienda Mágica'}
                onClick={activePanel === 'shop' ? onOpenHero : onOpenShop}
              >
                {activePanel === 'shop'
                  ? <><Shirt size={16} aria-hidden="true" /> Mi Héroe</>
                  : <><Store size={16} aria-hidden="true" /> Tienda Mágica</>}
              </button>
            )}
            <div className="child-hero-topbar-profile">
              <img src={avatarSrc} alt="" />
              <span>{displayName}</span>
            </div>
            <button type="button" className="child-hero-logout" onClick={onExit}>
              Cerrar sesión
            </button>
          </div>
        </header>
        <main className="child-hero-content">{children}</main>
      </div>
    </div>
  );
}

export default function ChildHeroPage({
  profile,
  modules = [],
  initialPanel = 'hero',
  onBack,
  onChangeProfile,
  onExit
}) {
  const [savedProfile, setSavedProfile] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadState, setLoadState] = useState('loading');
  const [serverAvailable, setServerAvailable] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [accessories, setAccessories] = useState([]);
  const [accessoryLoadState, setAccessoryLoadState] = useState('loading');
  const [accessoryLoadError, setAccessoryLoadError] = useState('');
  const [accessorySaveError, setAccessorySaveError] = useState('');
  const [isDraggingAccessory, setIsDraggingAccessory] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [message, setMessage] = useState('');
  const [activePanel, setActivePanel] = useState(initialPanel);

  const loadAccessories = useCallback(async (isActive = () => true) => {
    setAccessoryLoadState('loading');
    setAccessoryLoadError('');
    try {
      const result = await getChildAccessories();
      const ownedAccessories = normalizeAccessories(result?.accessories);
      if (!isActive()) return;
      setAccessories(ownedAccessories);
      setAccessoryLoadState('ready');
    } catch (error) {
      if (!isActive()) return;
      const catalogUnavailable = error.code === 'ACCESSORY_CATALOG_UNAVAILABLE';
      setAccessoryLoadError(catalogUnavailable
        ? 'El catálogo de accesorios aún no está disponible.'
        : 'No pudimos cargar tus accesorios. Inténtalo nuevamente.');
      setAccessoryLoadState(catalogUnavailable ? 'catalog-unavailable' : 'unavailable');
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      setLoadState('loading');
      setMessage('');
      setFieldError('');
      setAccessorySaveError('');
      try {
        const result = await getChildProfile();
        const confirmedProfile = normalizeProfile(result?.profile);
        if (!active) return;
        setSavedProfile(confirmedProfile);
        setDraft(confirmedProfile);
        setServerAvailable(true);
        setLoadState('ready');
        await loadAccessories(() => active);
      } catch (error) {
        if (!active) return;
        if (error.status === 404) {
          try {
            const previewProfile = normalizeProfile({
              id: profile.id,
              nickname: profile.nickname,
              avatarId: profile.avatarId,
              scale: 1,
              equippedAccessoryId: null
            });
            setSavedProfile(previewProfile);
            setDraft(previewProfile);
            setServerAvailable(false);
            setAccessoryLoadState('catalog-unavailable');
            setAccessoryLoadError('El catálogo de accesorios aún no está disponible.');
            setLoadState('ready');
          } catch (invalidProfileError) {
            setMessage(invalidProfileError.message);
            setLoadState('error');
          }
          return;
        }
        setMessage(error.status === 401 || error.status === 403
          ? 'Tu sesión ya no está disponible. Cierra sesión e ingresa nuevamente.'
          : error.message === 'La respuesta del perfil no tiene el formato esperado.'
            ? error.message
            : 'No pudimos cargar tu héroe. Inténtalo nuevamente.');
        setLoadState('error');
      }
    }

    loadProfile();
    return () => {
      active = false;
    };
  }, [loadAccessories, profile.avatarId, profile.id, profile.nickname]);

  const hasChanges = useMemo(() => {
    if (!savedProfile || !draft) return false;
    return (
      draft.nickname.trim() !== savedProfile.nickname ||
      draft.avatarId !== savedProfile.avatarId ||
      draft.scale !== savedProfile.scale ||
      draft.equippedAccessoryId !== savedProfile.equippedAccessoryId ||
      draft.equippedAccessoryPosition.x !== savedProfile.equippedAccessoryPosition.x ||
      draft.equippedAccessoryPosition.y !== savedProfile.equippedAccessoryPosition.y
    );
  }, [draft, savedProfile]);

  function updateDraft(changes) {
    setDraft((current) => ({ ...current, ...changes }));
    setFieldError('');
    setAccessorySaveError('');
    setMessage('');
  }

  function moveAccessoryToPoint(clientX, clientY, bounds) {
    if (!bounds.width || !bounds.height) return;
    updateDraft({
      equippedAccessoryPosition: {
        x: clampAccessoryPosition(((clientX - bounds.left) / bounds.width) * 100),
        y: clampAccessoryPosition(((clientY - bounds.top) / bounds.height) * 100)
      }
    });
  }

  function handleAccessoryPointerDown(event) {
    if (isSaving) return;
    event.preventDefault();
    event.currentTarget.parentElement?.setPointerCapture?.(event.pointerId);
    setIsDraggingAccessory(true);
  }

  function handleAccessoryPointerMove(event) {
    if (!isDraggingAccessory || isSaving) return;
    moveAccessoryToPoint(
      event.clientX,
      event.clientY,
      event.currentTarget.getBoundingClientRect()
    );
  }

  function finishAccessoryPointer(event) {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
    setIsDraggingAccessory(false);
  }

  function handleAccessoryKeyDown(event) {
    const movement = {
      ArrowUp: { x: 0, y: -ACCESSORY_POSITION_STEP },
      ArrowDown: { x: 0, y: ACCESSORY_POSITION_STEP },
      ArrowLeft: { x: -ACCESSORY_POSITION_STEP, y: 0 },
      ArrowRight: { x: ACCESSORY_POSITION_STEP, y: 0 }
    }[event.key];
    if (!movement) return;
    event.preventDefault();
    updateDraft({
      equippedAccessoryPosition: {
        x: clampAccessoryPosition(draft.equippedAccessoryPosition.x + movement.x),
        y: clampAccessoryPosition(draft.equippedAccessoryPosition.y + movement.y)
      }
    });
  }

  function discardChanges() {
    setDraft(savedProfile);
    setFieldError('');
    setAccessorySaveError('');
    setMessage(serverAvailable
      ? 'Restauramos la última personalización guardada.'
      : 'Restauramos la vista previa inicial. Estos datos no se han guardado en el servidor.');
  }

  async function saveChanges(event) {
    event.preventDefault();
    if (!draft || !savedProfile || isSaving || !serverAvailable) return;

    const nickname = draft.nickname.trim();
    if (nickname.length < 2 || nickname.length > 20) {
      setFieldError('El apodo debe tener entre 2 y 20 caracteres.');
      setMessage('');
      return;
    }
    if (!AVATAR_IDS.has(draft.avatarId) || !SCALE_VALUES.has(draft.scale)) {
      setMessage('Selecciona un avatar y una escala válidos.');
      return;
    }

    const updates = {};
    if (nickname !== savedProfile.nickname) updates.nickname = nickname;
    if (draft.avatarId !== savedProfile.avatarId) updates.avatarId = draft.avatarId;
    if (draft.scale !== savedProfile.scale) updates.scale = draft.scale;
    if (draft.equippedAccessoryId !== savedProfile.equippedAccessoryId) {
      updates.equippedAccessoryId = draft.equippedAccessoryId;
    }
    if (
      draft.equippedAccessoryPosition.x !== savedProfile.equippedAccessoryPosition.x ||
      draft.equippedAccessoryPosition.y !== savedProfile.equippedAccessoryPosition.y
    ) {
      updates.equippedAccessoryPosition = draft.equippedAccessoryPosition;
    }
    if (Object.keys(updates).length === 0) return;

    setIsSaving(true);
    setFieldError('');
    setMessage('');
    try {
      const result = await updateChildProfilePersonalization(updates);
      const confirmedProfile = normalizeProfile(result?.profile);
      setSavedProfile(confirmedProfile);
      setDraft(confirmedProfile);
      setMessage('¡Tu héroe quedó guardado!');
    } catch (error) {
      if (error.code === 'NICKNAME_ALREADY_EXISTS') {
        setFieldError(getErrorMessage(error));
      } else if ([
        'ACCESSORY_NOT_OWNED',
        'INCOMPATIBLE_ACCESSORY',
        'ACCESSORY_CATALOG_UNAVAILABLE'
      ].includes(error.code)) {
        setAccessorySaveError(getErrorMessage(error));
      } else {
        setMessage(getErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  }

  if (loadState === 'loading') {
    return (
      <ChildHeroDashboard
        profile={profile}
        modules={modules}
        activePanel={activePanel}
        onBack={onBack}
        onChangeProfile={onChangeProfile}
        onExit={onExit}
      >
        <p className="child-hero-status" role="status">Cargando tu héroe…</p>
      </ChildHeroDashboard>
    );
  }

  if (loadState === 'error') {
    return (
      <ChildHeroDashboard
        profile={profile}
        modules={modules}
        activePanel={activePanel}
        onBack={onBack}
        onChangeProfile={onChangeProfile}
        onExit={onExit}
      >
        <div className="child-hero-error-state">
          <p role="alert">{message}</p>
          <button className="button button-secondary" type="button" onClick={onBack}>
            <ArrowLeft size={17} aria-hidden="true" /> Volver a mis aventuras
          </button>
        </div>
      </ChildHeroDashboard>
    );
  }

  const selectedAvatar = AVATARS.find(({ id }) => id === draft.avatarId);
  const selectedAccessory = accessories.find(
    ({ id }) => id === draft.equippedAccessoryId
  );
  const selectedAccessoryImage = getChildAccessoryImage(selectedAccessory?.id);
  const selectedAccessoryPlacement = getChildAccessoryPlacement(selectedAccessory?.id);
  const equippedAccessoryPosition = selectedAccessoryPlacement.position
    ?? draft.equippedAccessoryPosition;
  const equippedAccessoryLabel = `Accesorio equipado: ${selectedAccessory?.name ?? draft.equippedAccessoryId}`;
  const equippedAccessoryContents = selectedAccessoryImage ? (
    <img src={selectedAccessoryImage} alt="" draggable="false" />
  ) : (
    <Sparkles size={25} aria-hidden="true" />
  );
  return (
    <ChildHeroDashboard
      profile={profile}
      nickname={draft.nickname}
      avatarId={draft.avatarId}
      modules={modules}
      activePanel={activePanel}
      shopAvailable={serverAvailable}
      onBack={onBack}
      onChangeProfile={onChangeProfile}
      onExit={onExit}
      onOpenHero={() => setActivePanel('hero')}
      onOpenShop={() => setActivePanel('shop')}
    >
      <div hidden={activePanel !== 'shop'}>
        <ChildShopPanel
          active={activePanel === 'shop'}
          onPurchased={loadAccessories}
        />
      </div>
      <div hidden={activePanel !== 'hero'}>
        <section className="child-hero-page">
        {!serverAvailable && (
          <p className="child-hero-notice" role="status">
            La API de personalización aún no está disponible. Puedes probar la vista previa, pero no se guardará.
          </p>
        )}

        <form className="child-hero-layout" onSubmit={saveChanges}>
          <div className="child-hero-preview-card">
            <div className="child-hero-preview-heading">
              <div>
                <span>PODIO DE PERSONALIZACIÓN</span>
                <h3>{draft.nickname.trim() || 'Tu héroe'}</h3>
              </div>
              <span className="child-hero-rank"><ShieldCheck size={14} aria-hidden="true" /> Perfil infantil</span>
            </div>
            <div className="child-hero-podium">
              <div className="child-hero-sparkle" aria-hidden="true">✦</div>
              <div
                className="child-hero-avatar"
                style={{ transform: `scale(${draft.scale})` }}
                onPointerMove={handleAccessoryPointerMove}
                onPointerUp={finishAccessoryPointer}
                onPointerCancel={finishAccessoryPointer}
                onLostPointerCapture={() => setIsDraggingAccessory(false)}
              >
                <img
                  className="child-hero-avatar-image"
                  src={`/assets/avatars/${draft.avatarId}.png`}
                  alt={`Avatar ${selectedAvatar.label}`}
                />
                {draft.equippedAccessoryId && selectedAccessoryPlacement.position && (
                  <span
                    className={`child-hero-equipped ${selectedAccessoryPlacement.type} fixed`}
                    role="img"
                    aria-label={equippedAccessoryLabel}
                    style={{
                      left: `${equippedAccessoryPosition.x}%`,
                      top: `${equippedAccessoryPosition.y}%`
                    }}
                  >
                    {equippedAccessoryContents}
                  </span>
                )}
                {draft.equippedAccessoryId && !selectedAccessoryPlacement.position && (
                  <button
                    className={`child-hero-equipped movable${isDraggingAccessory ? ' dragging' : ''}`}
                    type="button"
                    aria-label={equippedAccessoryLabel}
                    aria-describedby="child-hero-accessory-placement-help"
                    aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
                    title="Arrastra para mover o usa las flechas del teclado"
                    style={{
                      left: `${equippedAccessoryPosition.x}%`,
                      top: `${equippedAccessoryPosition.y}%`
                    }}
                    onPointerDown={handleAccessoryPointerDown}
                    onKeyDown={handleAccessoryKeyDown}
                    disabled={isSaving}
                  >
                    {equippedAccessoryContents}
                  </button>
                )}
              </div>
              <div className="child-hero-podium-base" aria-hidden="true" />
            </div>
            {draft.equippedAccessoryId && (
              <p className="child-hero-placement-hint" id="child-hero-accessory-placement-help">
                {selectedAccessoryPlacement.position
                  ? 'Este accesorio se coloca automáticamente en tu héroe.'
                  : 'Arrastra el accesorio sobre tu héroe para colocarlo o muévelo con las flechas.'}
              </p>
            )}
            <fieldset className="child-hero-scales">
              <legend>Escala del héroe</legend>
              {SCALES.map(({ value, label }) => (
                <label className={draft.scale === value ? 'selected' : ''} key={value}>
                  <input
                    type="radio"
                    name="hero-scale"
                    value={value}
                    checked={draft.scale === value}
                    onChange={() => updateDraft({ scale: value })}
                  />
                  <span>{value.toFixed(1)}× {label}</span>
                </label>
              ))}
            </fieldset>
          </div>

          <div className="child-hero-controls">
            <section className="child-hero-card">
              <h3>Nombre de CiberHéroe ✏️</h3>
              <p>Consejo de seguridad: nunca escribas tu nombre completo ni datos privados.</p>
              <label className="child-hero-label" htmlFor="child-hero-nickname">Apodo</label>
              <div className="child-hero-input-wrap">
                <input
                  id="child-hero-nickname"
                  maxLength={20}
                  value={draft.nickname}
                  onChange={(event) => updateDraft({ nickname: event.target.value })}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={fieldError ? 'child-hero-nickname-error' : 'child-hero-count'}
                />
                <span id="child-hero-count" aria-live="polite">{draft.nickname.length}/20</span>
              </div>
              {fieldError && <p className="child-hero-field-error" id="child-hero-nickname-error" role="alert">{fieldError}</p>}
              {message && serverAvailable && <p className="child-hero-feedback" role="status">{message}</p>}
              <div className="child-hero-form-actions">
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={!hasChanges || isSaving || !serverAvailable}
                >
                  <Save size={17} aria-hidden="true" />
                  {isSaving ? 'Guardando…' : 'Guardar cambios'}
                </button>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={discardChanges}
                  disabled={!hasChanges || isSaving}
                >
                  <RotateCcw size={17} aria-hidden="true" /> Descartar
                </button>
              </div>
            </section>

            <section className="child-hero-card">
              <div className="child-hero-card-heading">
                <div>
                  <h3>Elige tu Compañero Animal 🐾</h3>
                  <p>9 guardianes oficiales disponibles.</p>
                </div>
                <span>9 / 9</span>
              </div>
              <div className="child-hero-avatar-grid" role="group" aria-label="Avatares disponibles">
                {AVATARS.map(({ id, label }) => (
                  <button
                    className={draft.avatarId === id ? 'selected' : ''}
                    type="button"
                    key={id}
                    aria-label={label}
                    aria-pressed={draft.avatarId === id}
                    onClick={() => updateDraft({ avatarId: id })}
                  >
                    <img src={`/assets/avatars/${id}.png`} alt="" />
                    <span>{label}</span>
                    {draft.avatarId === id && <Check size={15} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </section>

            <section className="child-hero-card child-hero-accessory">
              <div className="child-hero-accessory-heading">
                <h3>Accesorios adquiridos</h3>
                <p>Solo puedes equipar accesorios de tu inventario que combinen con tu avatar.</p>
              </div>
              {accessoryLoadState === 'loading' && (
                <p className="child-hero-accessory-status" role="status">Cargando tus accesorios…</p>
              )}
              {(accessoryLoadState === 'unavailable' || accessoryLoadState === 'catalog-unavailable') && (
                <div className="child-hero-accessory-unavailable">
                  <div className="child-hero-accessory-unavailable-copy">
                    <p role="status">{accessoryLoadError}</p>
                  </div>
                  {serverAvailable && (
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => loadAccessories()}
                    >
                      Reintentar
                    </button>
                  )}
                </div>
              )}
              {accessoryLoadState === 'ready' && accessories.length === 0 && (
                <p className="child-hero-accessory-status">
                  No tienes accesorios adquiridos disponibles todavía.
                </p>
              )}
              {accessoryLoadState === 'ready' && accessories.length > 0 && (
                <div className="child-hero-accessory-grid" role="group" aria-label="Accesorios adquiridos">
                  {accessories.map((accessory) => {
                    const isCompatible = accessory.compatibleAvatarIds.includes(draft.avatarId);
                    const accessoryImage = getChildAccessoryImage(accessory.id);
                    return (
                      <button
                        className={draft.equippedAccessoryId === accessory.id ? 'selected' : ''}
                        type="button"
                        key={accessory.id}
                        aria-label={`${accessory.name}${isCompatible ? '' : ', incompatible con este avatar'}`}
                        aria-pressed={draft.equippedAccessoryId === accessory.id}
                        disabled={!isCompatible || isSaving}
                        onClick={() => updateDraft({
                          equippedAccessoryId: accessory.id,
                          ...(draft.equippedAccessoryId !== accessory.id
                            ? {
                                equippedAccessoryPosition: getChildAccessoryPlacement(accessory.id).position
                                  ?? DEFAULT_ACCESSORY_POSITION
                              }
                            : {})
                        })}
                      >
                        {accessoryImage ? (
                          <img src={accessoryImage} alt="" />
                        ) : (
                          <Sparkles size={20} aria-hidden="true" />
                        )}
                        <span>{accessory.name}</span>
                        {!isCompatible && <small>No compatible</small>}
                      </button>
                    );
                  })}
                </div>
              )}
              {accessorySaveError && (
                <p className="child-hero-accessory-error" role="alert">{accessorySaveError}</p>
              )}
              {draft.equippedAccessoryId && (
                <p className="child-hero-equipped-name">
                  Equipado: <strong>{selectedAccessory?.name ?? draft.equippedAccessoryId}</strong>
                </p>
              )}
              {draft.equippedAccessoryId && (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => updateDraft({
                    equippedAccessoryId: null,
                    equippedAccessoryPosition: DEFAULT_ACCESSORY_POSITION
                  })}
                  disabled={isSaving}
                >
                  Desequipar
                </button>
              )}
            </section>
          </div>
        </form>
        </section>
      </div>
    </ChildHeroDashboard>
  );
}
