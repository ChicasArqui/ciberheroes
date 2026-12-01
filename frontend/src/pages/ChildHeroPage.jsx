import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Gamepad2,
  Home,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Store,
  Trophy
} from 'lucide-react';
import Brand from '../components/Brand.jsx';
import {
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
  if (
    !SCALE_VALUES.has(scale) ||
    (equippedAccessoryId !== null && typeof equippedAccessoryId !== 'string')
  ) {
    throw new Error('La respuesta del perfil no tiene el formato esperado.');
  }

  return {
    id: profile.id,
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    scale,
    equippedAccessoryId
  };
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
  onBack,
  onExit,
  children
}) {
  const displayName = nickname.trim() || 'Tu héroe';
  const avatarSrc = `/assets/avatars/${avatarId}.png`;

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
            <small>Perfil infantil</small>
          </span>
          <ShieldCheck size={18} aria-label="Perfil protegido" />
        </div>

        <nav className="child-hero-navigation" aria-label="Navegación del espacio del héroe">
          <button type="button" className="child-hero-nav-item" onClick={onBack}>
            <span className="child-hero-nav-icon"><Home size={18} aria-hidden="true" /></span>
            <span>1. Inicio</span>
          </button>
          <button type="button" className="child-hero-nav-item" onClick={onBack}>
            <span className="child-hero-nav-icon"><BookOpen size={18} aria-hidden="true" /></span>
            <span>2. Lecciones y Mapa</span>
          </button>
          <button
            type="button"
            className="child-hero-nav-item"
            disabled
            title="Esta sección todavía no está disponible"
          >
            <span className="child-hero-nav-icon"><Gamepad2 size={18} aria-hidden="true" /></span>
            <span>3. Jugar Misión 20</span>
          </button>
          <button type="button" className="child-hero-nav-item active" aria-current="page">
            <span className="child-hero-nav-icon"><Sparkles size={18} aria-hidden="true" /></span>
            <span>4. Mi Héroe</span>
          </button>
          <button
            type="button"
            className="child-hero-nav-item"
            disabled
            title="La tienda se integrará en otra etapa"
          >
            <span className="child-hero-nav-icon"><Store size={18} aria-hidden="true" /></span>
            <span>5. Tienda Mágica</span>
          </button>
          <button
            type="button"
            className="child-hero-nav-item"
            disabled
            title="Esta sección todavía no está disponible"
          >
            <span className="child-hero-nav-icon"><Trophy size={18} aria-hidden="true" /></span>
            <span>6. Sala de Trofeos</span>
          </button>
        </nav>

        <div className="child-hero-sidebar-footer">
          <ShieldCheck size={17} aria-hidden="true" />
          <span>Tu espacio seguro</span>
        </div>
      </aside>

      <div className="child-hero-main">
        <header className="child-hero-topbar">
          <div className="child-hero-topbar-title">
            <Sparkles size={20} aria-hidden="true" />
            <h1>Vestidor &amp; Podio de Personalización</h1>
          </div>
          <div className="child-hero-topbar-actions">
            <button type="button" className="child-hero-back-top" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden="true" /> Aventuras
            </button>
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

export default function ChildHeroPage({ profile, onBack, onExit }) {
  const [savedProfile, setSavedProfile] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadState, setLoadState] = useState('loading');
  const [serverAvailable, setServerAvailable] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      setLoadState('loading');
      setMessage('');
      setFieldError('');
      try {
        const result = await getChildProfile();
        const confirmedProfile = normalizeProfile(result?.profile);
        if (!active) return;
        setSavedProfile(confirmedProfile);
        setDraft(confirmedProfile);
        setServerAvailable(true);
        setLoadState('ready');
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
  }, [profile.avatarId, profile.id, profile.nickname]);

  const hasChanges = useMemo(() => {
    if (!savedProfile || !draft) return false;
    return (
      draft.nickname.trim() !== savedProfile.nickname ||
      draft.avatarId !== savedProfile.avatarId ||
      draft.scale !== savedProfile.scale ||
      draft.equippedAccessoryId !== savedProfile.equippedAccessoryId
    );
  }, [draft, savedProfile]);

  function updateDraft(changes) {
    setDraft((current) => ({ ...current, ...changes }));
    setFieldError('');
    setMessage('');
  }

  function discardChanges() {
    setDraft(savedProfile);
    setFieldError('');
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
      } else {
        setMessage(getErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  }

  if (loadState === 'loading') {
    return (
      <ChildHeroDashboard profile={profile} onBack={onBack} onExit={onExit}>
        <p className="child-hero-status" role="status">Cargando tu héroe…</p>
      </ChildHeroDashboard>
    );
  }

  if (loadState === 'error') {
    return (
      <ChildHeroDashboard profile={profile} onBack={onBack} onExit={onExit}>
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
  return (
    <ChildHeroDashboard
      profile={profile}
      nickname={draft.nickname}
      avatarId={draft.avatarId}
      onBack={onBack}
      onExit={onExit}
    >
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
              <div className="child-hero-avatar" style={{ transform: `scale(${draft.scale})` }}>
                <img src={`/assets/avatars/${draft.avatarId}.png`} alt={`Avatar ${selectedAvatar.label}`} />
              </div>
              <div className="child-hero-podium-base" aria-hidden="true" />
              {draft.equippedAccessoryId && (
                <span className="child-hero-equipped" aria-label="Tienes un accesorio equipado">✨</span>
              )}
            </div>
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
              <div>
                <h3>Accesorio equipado</h3>
                {draft.equippedAccessoryId ? (
                  <p>Accesorio guardado: <strong>{draft.equippedAccessoryId}</strong></p>
                ) : (
                  <p>El catálogo y tus accesorios estarán disponibles cuando se integre la tienda.</p>
                )}
              </div>
              {draft.equippedAccessoryId && (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => updateDraft({ equippedAccessoryId: null })}
                >
                  Desequipar
                </button>
              )}
            </section>
          </div>
        </form>
      </section>
    </ChildHeroDashboard>
  );
}
