import { AVATARS, findChildAvatar } from '../services/childAvatars.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Eye, EyeOff, LogOut, Plus, RefreshCw, ShieldCheck, UsersRound, Pencil, LockKeyhole, Sparkles, Trash2 } from 'lucide-react';
import { createChildProfile, getChildProfiles, getGuardianFamily, logoutGuardian, updateChildProfile, resetChildProfilePin, deleteChildProfile } from '../services/api.js';
import FamilyCodeDisplay from '../components/FamilyCodeDisplay.jsx';
import GuardianProgressPanel from '../components/GuardianProgressPanel.jsx';
import './GuardianSpacePage.css';

const avatarFor = (id) => findChildAvatar(id) || AVATARS[0];

function generateTemporaryPin() {
  const range = 1_000_000;
  const maxAcceptedValue = Math.floor(0x1_0000_0000 / range) * range;
  const randomValue = new Uint32Array(1);

  do {
    globalThis.crypto.getRandomValues(randomValue);
  } while (randomValue[0] >= maxAcceptedValue);

  return String(randomValue[0] % range).padStart(6, '0');
}

function formatRetryAfter(seconds) {
  const retryAfter = Number(seconds);
  if (!Number.isFinite(retryAfter) || retryAfter <= 0) return '15 minutos';
  if (retryAfter >= 60) return `${Math.ceil(retryAfter / 60)} min`;
  return `${retryAfter} segundos`;
}

function ProfileForm({ initialProfile, onCancel, onSave, isSaving }) {
  const [nickname, setNickname] = useState(initialProfile?.nickname || '');
  const [avatarId, setAvatarId] = useState(initialProfile?.avatarId || 'zorro');
  const [temporaryPin, setTemporaryPin] = useState(() => (
    initialProfile ? '' : generateTemporaryPin()
  ));
  const [confirmationPin, setConfirmationPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showConfirmationPin, setShowConfirmationPin] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [error, setError] = useState('');

  async function copyTemporaryPin() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(temporaryPin);
      } else {
        const temporaryInput = document.createElement('textarea');
        temporaryInput.value = temporaryPin;
        temporaryInput.setAttribute('readonly', '');
        temporaryInput.style.position = 'fixed';
        temporaryInput.style.opacity = '0';
        temporaryInput.style.pointerEvents = 'none';
        document.body.appendChild(temporaryInput);
        temporaryInput.select();
        temporaryInput.setSelectionRange(0, temporaryInput.value.length);
        const copied = document.execCommand('copy');
        document.body.removeChild(temporaryInput);
        if (!copied) throw new Error('No se pudo copiar');
      }
      setCopyStatus('¡PIN copiado!');
    } catch {
      setCopyStatus('No se pudo copiar el PIN. Selecciónalo y cópialo manualmente.');
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (nickname.trim().length < 2 || nickname.trim().length > 20) {
      setError('El apodo debe tener entre 2 y 20 caracteres.'); return;
    }
    const isSettingTemporaryPin = !initialProfile;
    if (isSettingTemporaryPin && !/^\d{6}$/.test(temporaryPin)) {
      setError('El PIN temporal debe tener exactamente 6 números.'); return;
    }
    if (isSettingTemporaryPin && confirmationPin !== temporaryPin) {
      setError('La confirmación del PIN no coincide. Verifica los números.');
      return;
    }
    try {
      await onSave({
        nickname: nickname.trim(),
        avatarId,
        ...(isSettingTemporaryPin ? { temporaryPin, confirmationPin } : {})
      });
    } catch (saveError) {
      const messages = {
        INVALID_NICKNAME: 'El apodo debe tener entre 2 y 20 caracteres.',
        INVALID_AVATAR: 'Selecciona uno de los avatares disponibles.',
        INVALID_TEMPORARY_PIN: 'El PIN temporal debe tener 6 números.',
        TEMPORARY_PIN_MISMATCH: 'La confirmación del PIN no coincide. Verifica los números.',
        NICKNAME_ALREADY_EXISTS: 'Ya existe un perfil activo con ese apodo en tu familia.',
        TOO_MANY_REQUESTS: `Alcanzaste el límite de perfiles. Vuelve a intentarlo en ${formatRetryAfter(saveError.retryAfter)}.`,
        PROFILE_NOT_FOUND: 'Este perfil ya no existe. Actualiza la lista.',
        FAMILY_NOT_FOUND: 'No encontramos tu familia. Vuelve a iniciar sesión.',
      };
      setError(messages[saveError.code] || 'No pudimos guardar el perfil. Inténtalo otra vez.');
    }
  }

  const selected = avatarFor(avatarId);
  return (
    <section className={`cib20-form-page ${initialProfile ? 'is-editing' : 'is-creating'}`}>
      <div className="cib20-form-topline">
        <button className="cib20-form-back" type="button" onClick={onCancel}>
          <ArrowLeft size={18} /> {initialProfile ? 'Volver a perfiles' : 'Volver'}
        </button>
        <div className="cib20-form-tags">
          {!initialProfile && <span className="cib20-form-tag mission"><i /> MISIÓN: CIB-20</span>}
          <span className="cib20-form-tag guardian"><ShieldCheck size={14} /> {initialProfile ? 'Editando CiberHéroe' : 'Nuevo Guardián Digital'}</span>
        </div>
      </div>

      <div className="cib20-form-heading">
        <p className="cib20-eyebrow"><i /> {initialProfile ? 'PORTAL DEL GUARDIÁN' : 'NUEVO PERFIL INFANTIL'}</p>
        <h1>{initialProfile ? <>Editar <span>CiberHéroe</span></> : <>Crear <span>CiberHéroe</span> <b>🚀</b></>}</h1>
        <p>{initialProfile ? 'Actualiza el apodo o el avatar del perfil infantil seleccionado.' : 'Completa la información para sumar un nuevo héroe a tu equipo familiar.'}</p>
      </div>

      {initialProfile && (
        <div className="cib20-edit-profile-strip">
          <div className={`cib20-edit-strip-avatar ${selected.tone}`}><img src={selected.image} alt="" /></div>
          <div className="cib20-edit-strip-copy">
            <small>PERFIL FAMILIAR ACTIVO</small>
            <strong>{nickname || initialProfile.nickname}</strong>
          </div>
          <span className="cib20-sync-badge"><ShieldCheck size={14} /> Perfil sincronizado</span>
        </div>
      )}

      <div className="cib20-form-layout">
        <form className="cib20-form-card" onSubmit={submit}>
          <div className="cib20-form-field">
            <div className="cib20-form-label-row">
              <label htmlFor="child-nickname">Apodo del <span>CiberHéroe</span></label>
              {initialProfile && <small>Visible en misiones digitales</small>}
            </div>
            <div className="cib20-form-input-wrap">
              <input
                id="child-nickname"
                aria-label="Apodo"
                className="cib20-form-input"
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                minLength={2}
                maxLength={20}
                placeholder="Escribe un apodo (ej. Valentina)"
                autoComplete="off"
                required
              />
              <Sparkles size={18} />
            </div>
            {!initialProfile && <span className="cib20-form-hint">Usa un apodo de entre 2 y 20 caracteres. Evita el nombre completo del niño.</span>}
          </div>

          {initialProfile && (
            <div className="cib20-edit-security-note">
              <span><ShieldCheck size={18} /></span>
              <div><strong>Gestión de accesos y seguridad infantil</strong><small>El PIN del perfil es gestionado de manera segura y privada por el niño en su dispositivo.</small></div>
            </div>
          )}

          <div className="cib20-form-avatar-section">
            <div className="cib20-form-section-heading">
              <h2>Elige un nuevo <span>avatar</span></h2>
              <small>{initialProfile ? '9 héroes disponibles' : '9 disponibles'}</small>
            </div>
            <div className="cib20-form-avatar-grid" role="group" aria-label="Avatares disponibles">
              {AVATARS.map((avatar) => (
                <button
                  className={`cib20-form-avatar ${avatar.tone}${avatarId === avatar.id ? ' selected' : ''}`}
                  key={avatar.id}
                  type="button"
                  onClick={() => setAvatarId(avatar.id)}
                  aria-pressed={avatarId === avatar.id}
                  aria-label={avatar.label}
                >
                  {avatarId === avatar.id && <span className="cib20-form-avatar-check"><Check size={14} /></span>}
                  <img src={avatar.image} alt="" />
                  {!initialProfile && <small>{avatar.label}</small>}
                </button>
              ))}
            </div>
            {initialProfile && <p className="cib20-form-avatar-help">Toca para elegir tu personaje favorito.</p>}
          </div>

          {!initialProfile && (
            <div className="cib20-form-pin-panel">
              <div className="cib20-form-pin-heading">
                <div><span className="cib20-form-pin-lock"><LockKeyhole size={16} /></span><h2>PIN temporal <span>autogenerado</span></h2></div>
                <span className="cib20-form-auto"><ShieldCheck size={13} /> Auto-asignado</span>
              </div>
              <input
                className="cib20-form-pin-digits"
                type="text"
                aria-label="PIN temporal generado"
                value={showPin ? '••••••' : temporaryPin}
                readOnly
                autoComplete="off"
                spellCheck="false"
              />
              <div className="cib20-form-pin-actions">
                <button
                  type="button"
                  onClick={() => setShowPin((value) => !value)}
                  aria-label={showPin ? 'Mostrar PIN temporal generado' : 'Ocultar PIN temporal generado'}
                  aria-pressed={!showPin}
                  disabled={isSaving}
                >
                  {showPin ? <Eye size={15} /> : <EyeOff size={15} />}
                  {showPin ? 'Mostrar PIN' : 'Ocultar PIN'}
                </button>
                <button type="button" onClick={() => {
                  setTemporaryPin(generateTemporaryPin());
                  setConfirmationPin('');
                  setCopyStatus('');
                  setError('');
                }} disabled={isSaving}>
                  <RefreshCw size={15} /> Generar otro PIN
                </button>
                <button className="copy" type="button" onClick={copyTemporaryPin} disabled={isSaving}>
                  <Copy size={15} /> Copiar PIN
                </button>
              </div>
              <div className="cib20-form-field cib20-form-pin-confirmation">
                <label htmlFor="confirm-temporary-pin">
                  Confirmar PIN temporal
                </label>

                <div className="cib20-pin-confirmation-control">
                  <input
                    id="confirm-temporary-pin"
                    className="cib20-form-input"
                    type={showConfirmationPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    pattern="[0-9]{6}"
                    value={confirmationPin}
                    onChange={(event) => {
                      setConfirmationPin(event.target.value.replace(/\D/g, ''));
                      setError('');
                    }}
                    placeholder="Ingresa nuevamente los 6 dígitos"
                    autoComplete="off"
                    required
                  />
                  <button
                    className="cib20-pin-visibility"
                    type="button"
                    onClick={() => setShowConfirmationPin((visible) => !visible)}
                    aria-label={showConfirmationPin
                      ? 'Ocultar confirmación del PIN'
                      : 'Mostrar confirmación del PIN'}
                    aria-pressed={showConfirmationPin}
                    disabled={isSaving}
                  >
                    {showConfirmationPin
                      ? <EyeOff aria-hidden="true" size={20} />
                      : <Eye aria-hidden="true" size={20} />}
                  </button>
                </div>

                <span className="cib20-form-hint">
                  Confirma el PIN generado para evitar errores al compartirlo.
                </span>
              </div>
              {copyStatus && <p className="cib20-form-copy-status" role="status">{copyStatus}</p>}
              <div className="cib20-form-security-warning">
                <span>ⓘ</span>
                <p><strong>Aviso de seguridad para el Guardián:</strong> Por seguridad, este PIN solo se muestra durante la creación del perfil. Guárdalo para que el niño pueda acceder. El CiberHéroe creará su PIN definitivo en su primer ingreso.</p>
              </div>
            </div>
          )}

          {initialProfile && (
            <div className="cib20-edit-pin-notice">
              <LockKeyhole size={20} />
              <div><strong>PIN del perfil</strong><span>{initialProfile.mustChangePin ? 'El niño debe cambiar su PIN en su próximo acceso.' : 'El perfil ya configuró su PIN personal.'}</span></div>
              <b>{initialProfile.mustChangePin ? 'Cambio pendiente' : 'PIN protegido'}</b>
            </div>
          )}

          {error && <p className="cib20-error" role="alert">{error}</p>}
          <div className="cib20-form-actions">
            <button className="cib20-form-cancel" type="button" onClick={onCancel} disabled={isSaving}>Cancelar</button>
            <button
              className="cib20-form-submit"
              type="submit"
              aria-label={initialProfile ? 'Guardar cambios' : 'Crear CiberHéroe'}
              disabled={isSaving}
            >
              {initialProfile ? <Check size={18} /> : <Sparkles size={18} />}
              {isSaving ? 'Guardando…' : initialProfile ? 'Guardar cambios' : 'Crear perfil'}
            </button>
          </div>
        </form>

        <aside className="cib20-form-aside">
          {initialProfile ? (
            <>
              <div className="cib20-edit-preview-card">
                <div className="cib20-edit-preview-top"><span><span className="eye-dot">◉</span> Previsualización <b>en vivo</b></span><span className="stars">☆ ☆ ☆</span></div>
                <div className={`cib20-edit-preview-avatar ${selected.tone}`}><img src={selected.image} alt={`Avatar ${selected.label}`} /></div>
                <h2>{nickname.trim() || 'Tu CiberHéroe'}</h2>
                <span className="cib20-edit-role">{selected.label} {selected.label === 'Zorro' ? 'Protector' : 'CiberHéroe'}</span>
                <p>Especialista en Navegación y Exploración Segura</p>
                <div className="cib20-edit-preview-badges"><span><ShieldCheck size={13} /> PIN Protegido</span><span>♜ Perfil infantil</span></div>
                <div className="cib20-edit-live"><span>◉</span> Previsualización en vivo</div>
              </div>
              <div className="cib20-edit-pipo-guide">
                <span><Sparkles size={22} /></span><div><strong>¡Así se ve tu CiberHéroe! <small>PIPO GUÍA</small></strong><p>Los cambios de avatar o apodo se sincronizarán en tiempo real en la tableta del niño al guardar.</p></div>
              </div>
            </>
          ) : (
            <>
              <div className="cib20-create-pipo-card">
                <div className="cib20-create-speech">
                  <span>⚑</span>
                  <div><h2>¡Un nuevo <b>CiberHéroe</b> se une al equipo!</h2><p>Elige su avatar, un apodo cariñoso y entrega el PIN temporal para su primera aventura.</p></div>
                </div>
                <div className="cib20-create-pipo"><img src="/assets/pipo-bienvenida.png" alt="Pipo, tu compañero de aventuras" /></div>
                <div className="cib20-create-caption"><ShieldCheck size={16} /> Pipo, tu compañero de aventuras</div>
              </div>
              <div className="cib20-create-credential">
                <div className="cib20-create-credential-head"><span><ShieldCheck size={15} /> CREDENCIAL EN VIVO</span><small>Tu nuevo perfil</small></div>
                <div className="cib20-create-credential-body">
                  <div className={`cib20-create-credential-avatar ${selected.tone}`}><img src={selected.image} alt="" /></div>
                  <div><h2>{nickname.trim() || 'Nuevo Héroe'}</h2><p>{selected.label} {selected.label === 'Zorro' ? 'Valiente' : 'CiberHéroe'}</p><small>Perfil infantil • Nivel inicial</small></div>
                </div>
                <div className="cib20-create-credential-foot"><span>☆ ☆ ☆</span><b>Listo para entrenar</b></div>
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}

function PinResetForm({ profile, onCancel, onReset, isSaving }) {
  const [temporaryPin, setTemporaryPin] = useState(generateTemporaryPin);
  const [confirmationPin, setConfirmationPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showConfirmationPin, setShowConfirmationPin] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [error, setError] = useState('');

  async function copyTemporaryPin() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(temporaryPin);
      } else {
        const temporaryInput = document.createElement('textarea');
        temporaryInput.value = temporaryPin;
        temporaryInput.setAttribute('readonly', '');
        temporaryInput.style.position = 'fixed';
        temporaryInput.style.opacity = '0';
        temporaryInput.style.pointerEvents = 'none';
        document.body.appendChild(temporaryInput);
        temporaryInput.select();
        temporaryInput.setSelectionRange(0, temporaryInput.value.length);
        const copied = document.execCommand('copy');
        document.body.removeChild(temporaryInput);
        if (!copied) throw new Error('No se pudo copiar');
      }
      setCopyStatus('¡PIN copiado!');
    } catch {
      setCopyStatus('No se pudo copiar el PIN. Selecciónalo y cópialo manualmente.');
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError('');

    if (!/^\d{6}$/.test(temporaryPin)) {
      setError('El PIN temporal debe tener exactamente 6 números.');
      return;
    }
    if (confirmationPin !== temporaryPin) {
      setError('La confirmación del PIN no coincide. Verifica los números.');
      return;
    }

    try {
      await onReset({ temporaryPin, confirmationPin });
    } catch (resetError) {
      const messages = {
        INVALID_TEMPORARY_PIN: 'El PIN temporal debe tener 6 números.',
        TEMPORARY_PIN_MISMATCH: 'La confirmación del PIN no coincide. Verifica los números.',
        PROFILE_NOT_FOUND: 'Este perfil ya no existe. Actualiza la lista.',
        FAMILY_NOT_FOUND: 'No encontramos tu familia. Vuelve a iniciar sesión.',
        TOO_MANY_REQUESTS: `Alcanzaste el límite de renovaciones. Vuelve a intentarlo en ${formatRetryAfter(resetError.retryAfter)}.`,
        PROFILE_RATE_LIMIT_UNAVAILABLE: 'No pudimos comprobar el límite de renovaciones. Inténtalo más tarde.'
      };
      setError(messages[resetError.code] || 'No pudimos renovar el PIN. Inténtalo otra vez.');
    }
  }

  return (
    <section className="cib20-form-page is-editing is-resetting-pin">
      <div className="cib20-form-topline">
        <button className="cib20-form-back" type="button" onClick={onCancel}>
          <ArrowLeft size={18} /> Volver a perfiles
        </button>
        <div className="cib20-form-tags">
          <span className="cib20-form-tag guardian"><ShieldCheck size={14} /> Seguridad infantil</span>
        </div>
      </div>

      <div className="cib20-form-heading">
        <p className="cib20-eyebrow"><i /> RECUPERACIÓN DE ACCESO</p>
        <h1>Renovar <span>PIN temporal</span></h1>
        <p>Genera un nuevo PIN de acceso para {profile.nickname}. Al renovarlo, las sesiones anteriores se cerrarán.</p>
      </div>

      <div className="cib20-form-layout">
        <form className="cib20-form-card" onSubmit={submit}>
          <div className="cib20-form-pin-panel">
            <div className="cib20-form-pin-heading">
              <div><span className="cib20-form-pin-lock"><LockKeyhole size={16} /></span><h2>Nuevo PIN <span>temporal</span></h2></div>
              <span className="cib20-form-auto"><ShieldCheck size={13} /> Auto-asignado</span>
            </div>
            <input
              className="cib20-form-pin-digits"
              type="text"
              aria-label="Nuevo PIN temporal generado"
              value={showPin ? '••••••' : temporaryPin}
              readOnly
              autoComplete="off"
              spellCheck="false"
            />
            <div className="cib20-form-pin-actions">
              <button
                type="button"
                onClick={() => setShowPin((value) => !value)}
                aria-label={showPin ? 'Mostrar PIN temporal generado' : 'Ocultar PIN temporal generado'}
                aria-pressed={!showPin}
                disabled={isSaving}
              >
                {showPin ? <Eye size={15} /> : <EyeOff size={15} />}
                {showPin ? 'Mostrar PIN' : 'Ocultar PIN'}
              </button>
              <button type="button" onClick={() => {
                setTemporaryPin(generateTemporaryPin());
                setConfirmationPin('');
                setCopyStatus('');
                setError('');
              }} disabled={isSaving}>
                <RefreshCw size={15} /> Generar otro PIN
              </button>
              <button className="copy" type="button" onClick={copyTemporaryPin} disabled={isSaving}>
                <Copy size={15} /> Copiar PIN
              </button>
            </div>
            <div className="cib20-form-field cib20-form-pin-confirmation">
              <label htmlFor="confirm-reset-pin">Confirmar PIN temporal</label>
              <div className="cib20-pin-confirmation-control">
                <input
                  id="confirm-reset-pin"
                  className="cib20-form-input"
                  type={showConfirmationPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  value={confirmationPin}
                  onChange={(event) => {
                    setConfirmationPin(event.target.value.replace(/\D/g, ''));
                    setError('');
                  }}
                  placeholder="Ingresa nuevamente los 6 dígitos"
                  autoComplete="off"
                  required
                />
                <button
                  className="cib20-pin-visibility"
                  type="button"
                  onClick={() => setShowConfirmationPin((visible) => !visible)}
                  aria-label={showConfirmationPin
                    ? 'Ocultar confirmación del PIN'
                    : 'Mostrar confirmación del PIN'}
                  aria-pressed={showConfirmationPin}
                  disabled={isSaving}
                >
                  {showConfirmationPin
                    ? <EyeOff aria-hidden="true" size={20} />
                    : <Eye aria-hidden="true" size={20} />}
                </button>
              </div>
              <span className="cib20-form-hint">Confirma el PIN generado para evitar errores al compartirlo.</span>
            </div>
            {copyStatus && <p className="cib20-form-copy-status" role="status">{copyStatus}</p>}
            <div className="cib20-form-security-warning">
              <span>ⓘ</span>
              <p><strong>Aviso de seguridad:</strong> Este PIN solo se muestra ahora. Guárdalo para compartirlo con el niño por un canal seguro; deberá crear un PIN definitivo en su próximo ingreso.</p>
            </div>
          </div>
          {error && <p className="cib20-error" role="alert">{error}</p>}
          <div className="cib20-form-actions">
            <button className="cib20-form-cancel" type="button" onClick={onCancel} disabled={isSaving}>Cancelar</button>
            <button className="cib20-form-submit" type="submit" disabled={isSaving}>
              <RefreshCw size={18} /> {isSaving ? 'Renovando…' : 'Renovar PIN'}
            </button>
          </div>
        </form>

        <aside className="cib20-form-aside">
          <div className="cib20-edit-security-note">
            <span><ShieldCheck size={18} /></span>
            <div><strong>Acceso temporal y limitado</strong><small>El PIN temporal solo permite cambiarlo por uno definitivo o cerrar sesión. La renovación revoca los accesos anteriores.</small></div>
          </div>
          <div className="cib20-reset-pipo">
            <img src="/assets/pipo-bienvenida.png" alt="Pipo, compañero de aventuras" />
            <div className="cib20-reset-pipo-message">
              <strong>¡Pipo te acompaña!</strong>
              <span>Un nuevo PIN para seguir la aventura.</span>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

export default function GuardianSpacePage({ onLogin, onHome }) {
  const [profiles, setProfiles] = useState([]);
  const [familyCode, setFamilyCode] = useState('');
  const [sessionStatus, setSessionStatus] = useState('checking');
  const [pageError, setPageError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingProfile, setEditingProfile] = useState(null);
  const [resettingProfile, setResettingProfile] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [deletingProfileIds, setDeletingProfileIds] = useState(() => new Set());
  const [progressProfileId, setProgressProfileId] = useState(null);
  const progressTrigger = useRef(null);
  const progressProfile = profiles.find(profile =>
    profile.id === progressProfileId && !deletingProfileIds.has(profile.id)
  );

  const loadSpace = useCallback(async () => {
    setSessionStatus('checking'); setPageError('');
    try {
      const [family, result] = await Promise.all([getGuardianFamily(), getChildProfiles()]);
      setFamilyCode(family.familyCode || '');
      setProfiles((result.profiles || []).map((profile) => ({ ...profile, id: profile.id || profile._id })));
      setSessionStatus('authenticated');
    } catch (error) {
      if (error.status === 401) { onLogin(); return; }
      setPageError(error.code === 'FAMILY_NOT_FOUND' ? 'Tu cuenta todavía no tiene una familia asociada.' : 'No pudimos comprobar tu sesión. Revisa tu conexión e inténtalo de nuevo.');
      setSessionStatus('error');
    }
  }, [onLogin]);
  useEffect(() => { loadSpace(); }, [loadSpace]);

  function closeProgress() {
    setProgressProfileId(null);
    progressTrigger.current?.focus();
  }

  const handleProgressSessionExpired = useCallback(() => {
    setProgressProfileId(null);
    setProfiles([]);
    setFamilyCode('');
    onLogin();
  }, [onLogin]);

  const handleProgressProfileUnavailable = useCallback(profileId => {
    setProfiles(current => current.filter(profile => profile.id !== profileId));
    setProgressProfileId(current => current === profileId ? null : current);
    setSuccessMessage('');
    setPageError('Este perfil ya no está disponible.');
  }, []);

  async function saveProfile(values) {
    setIsSaving(true);
    setSuccessMessage('');
    try {
      if (editingProfile) {
        const result = await updateChildProfile(editingProfile.id, values);
        const updatedProfile = { ...result.profile, id: result.profile.id || result.profile._id || editingProfile.id };
        setProfiles((current) => current.map((profile) => profile.id === editingProfile.id ? updatedProfile : profile));
        setSuccessMessage('¡Perfil de CiberHéroe actualizado correctamente!');
      } else {
        const result = await createChildProfile(values);
        const createdProfile = { ...result.profile, id: result.profile.id || result.profile._id };
        if (!createdProfile.id) throw new Error('PROFILE_RESPONSE_INVALID');
        setProfiles((current) => [...current, createdProfile]);
        setSuccessMessage('¡CiberHéroe creado correctamente!');
      }
      setShowForm(false);
      setEditingProfile(null);
    } finally { setIsSaving(false); }
  }

  async function handleResetPin(values) {
    setIsSaving(true);
    setSuccessMessage('');
    setPageError('');
    try {
      const result = await resetChildProfilePin(resettingProfile.id, values);
      const updatedProfile = {
        ...result.profile,
        id: result.profile.id || result.profile._id || resettingProfile.id
      };
      setProfiles((current) => current.map((profile) => (
        profile.id === resettingProfile.id ? updatedProfile : profile
      )));
      setResettingProfile(null);
      setSuccessMessage(`PIN temporal renovado para ${resettingProfile.nickname}.`);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteProfile(profile) {
    const confirmed = window.confirm(`¿Dar de baja el perfil de ${profile.nickname}? Se conservarán sus datos y progreso.`);
    if (!confirmed) return;
    setDeletingProfileIds(current => new Set(current).add(profile.id));
    setProgressProfileId(current => current === profile.id ? null : current);
    setPageError('');
    setSuccessMessage('');
    try {
      await deleteChildProfile(profile.id);
      setProfiles((current) => current.filter((item) => item.id !== profile.id));
      setSuccessMessage(`El perfil de ${profile.nickname} se dio de baja. Sus datos y progreso se conservaron.`);
    } catch (error) {
      if (error.status === 401) {
        handleProgressSessionExpired();
        return;
      }
      if (error.code === 'PROFILE_NOT_FOUND') {
        handleProgressProfileUnavailable(profile.id);
        return;
      }
      const messages = {
        INVALID_PROFILE_ID: 'No se pudo identificar el perfil que deseas eliminar.',
        FAMILY_NOT_FOUND: 'No encontramos tu familia. Vuelve a iniciar sesión.',
      };
      setPageError(messages[error.code] || 'No pudimos eliminar el perfil. Inténtalo otra vez.');
    } finally {
      setDeletingProfileIds(current => {
        const pendingIds = new Set(current);
        pendingIds.delete(profile.id);
        return pendingIds;
      });
    }
  }
  async function handleLogout() {
    setIsLoggingOut(true);
    try { await logoutGuardian(); onHome(); }
    catch (error) {
      if (error.status === 401) { onHome(); return; }
      setPageError('No se pudo cerrar la sesión. Inténtalo de nuevo.');
      setIsLoggingOut(false);
    }
  }

  if (sessionStatus === 'checking') return <main className="guardian-space-placeholder guardian-space-status"><p role="status">Comprobando tu sesión del Guardián…</p></main>;
  if (sessionStatus === 'error') return <main className="guardian-space-placeholder guardian-space-status"><p role="alert">{pageError}</p><button className="cib20-primary-button" type="button" onClick={loadSpace}><RefreshCw size={17} /> Reintentar</button><button className="cib20-secondary-button" type="button" onClick={onHome}>Volver al inicio</button></main>;

  if (resettingProfile) return <main className="guardian-dashboard"><PinResetForm profile={resettingProfile} onCancel={() => setResettingProfile(null)} onReset={handleResetPin} isSaving={isSaving} /></main>;
  if (showForm) return <main className="guardian-dashboard"><ProfileForm initialProfile={editingProfile} onCancel={() => { setShowForm(false); setEditingProfile(null); }} onSave={saveProfile} isSaving={isSaving} /></main>;

  return (
    <main className="guardian-dashboard cib20-dashboard">
      <header className="guardian-dashboard-header cib20-site-header">
        <div className="guardian-dashboard-brand"><span className="cib20-brand-shield"><ShieldCheck size={24} /></span><span>Ciber<span>Héroes</span><i /></span></div>
        <nav className="guardian-dashboard-nav" aria-label="Navegación del Guardián"><span className="active"><UsersRound size={18} /> Mi familia</span></nav>
        <div className="guardian-dashboard-actions">
          <span className="guardian-welcome-label"><i /> Espacio del Guardián</span>
          <button className="cib20-logout-button" type="button" onClick={handleLogout} disabled={isLoggingOut}><LogOut size={17} /> {isLoggingOut ? 'Cerrando…' : 'Cerrar sesión'}</button>
          <span className="cib20-user-icon"><UsersRound size={17} /></span>
        </div>
      </header>

      <div className="cib20-dashboard-layout">
        <section className="cib20-dashboard-main">
          <div className="guardian-dashboard-intro cib20-dashboard-intro">
            <div className="guardian-dashboard-intro-copy">
              <p className="cib20-eyebrow"><i /> ESPACIO DEL GUARDIÁN</p>
              <h1>¡Estos son tus <span>CiberHéroes!</span></h1>
              <p>Administra los perfiles de tu familia.</p>
            </div>
          </div>

          {familyCode && <FamilyCodeDisplay familyCode={familyCode} />}

          <section className="guardian-profiles-section cib20-dashboard-profiles">
            <div className="guardian-section-heading">
              <div><h2><span className="cib20-section-icon"><UsersRound size={21} /></span> Perfiles <span>infantiles</span></h2></div>
              <button className="cib20-primary-button cib20-create-profile-button" type="button" onClick={() => { setSuccessMessage(''); setEditingProfile(null); setShowForm(true); }}><Plus size={19} /> Crear perfil</button>
            </div>
            {successMessage && <p className="cib20-success" role="status"><Check size={17} /> {successMessage}</p>}
            {pageError && <p className="cib20-error" role="alert">{pageError}</p>}
            {profiles.length === 0 ? (
              <div className="cib20-empty-state"><div className="cib20-empty-art">🛡️</div><h3>¡Tu equipo está por comenzar!</h3><p>Aún no has creado perfiles infantiles. Agrega el primero para iniciar esta aventura.</p><button className="cib20-primary-button" type="button" onClick={() => setShowForm(true)}><Plus size={18} /> Crear primer perfil</button></div>
            ) : (
              <div className="cib20-profile-grid cib20-dashboard-profile-grid">
                {profiles.map((profile) => {
                  const avatar = avatarFor(profile.avatarId);
                  const isDeleting = deletingProfileIds.has(profile.id);
                  return (
                    <article className="cib20-profile-card cib20-dashboard-profile-card" key={profile.id}>
                      <div className={`cib20-profile-avatar ${avatar.tone}`}><img src={avatar.image} alt={`Avatar de ${avatar.label}`} /></div>
                      <div className="cib20-profile-info"><h3>{profile.nickname}</h3><small className={profile.mustChangePin ? 'pending' : 'ready'}>{profile.mustChangePin ? '⚠ Cambio de PIN pendiente' : '✓ PIN configurado'}</small></div>
                      <div className="cib20-profile-actions">
                        <button className="cib20-icon-button" type="button" onClick={() => { setSuccessMessage(''); setEditingProfile(profile); setShowForm(true); }} aria-label={`Editar perfil de ${profile.nickname}`} title="Editar perfil"><Pencil size={16} /><span>Editar</span></button>
                        <button className="cib20-icon-button cib20-renew-button" type="button" onClick={() => { setSuccessMessage(''); setPageError(''); setResettingProfile(profile); }} aria-label={`Renovar PIN de ${profile.nickname}`} title="Renovar PIN"><RefreshCw size={16} /><span>Renovar PIN</span></button>
                        <button className="cib20-icon-button cib20-delete-button" type="button" onClick={() => handleDeleteProfile(profile)} disabled={isDeleting} aria-label={`Eliminar perfil de ${profile.nickname}`} title="Eliminar perfil"><Trash2 size={16} /><span>{isDeleting ? 'Eliminando…' : 'Eliminar'}</span></button>
                      </div>
                      <button
                        className="guardian-progress-button guardian-progress-trigger"
                        type="button"
                        disabled={isDeleting}
                        aria-label={`Ver progreso de ${profile.nickname}`}
                        aria-expanded={profile.id === progressProfile?.id}
                        aria-controls="guardian-profile-progress"
                        onClick={event => {
                          if (profile.id === progressProfileId) {
                            closeProgress();
                            return;
                          }
                          setPageError('');
                          progressTrigger.current = event.currentTarget;
                          setProgressProfileId(profile.id);
                        }}
                      >
                        Ver progreso
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
            <div id="guardian-profile-progress">
              {progressProfile && (
                <GuardianProgressPanel
                  key={progressProfile.id}
                  profile={progressProfile}
                  avatar={avatarFor(progressProfile.avatarId)}
                  onClose={closeProgress}
                  onSessionExpired={handleProgressSessionExpired}
                  onProfileUnavailable={handleProgressProfileUnavailable}
                />
              )}
            </div>
          </section>
        </section>

        <aside className="cib20-dashboard-aside">
          <div className="cib20-dashboard-pipo-card">
            <div className="cib20-dashboard-speech"><span>✦</span><div><h2>¡Tu equipo <b>está creciendo!</b></h2><p>Aquí puedes crear, editar y administrar los perfiles de los pequeños CiberHéroes.</p></div></div>
            <div className="cib20-dashboard-pipo-art"><img src="/assets/pipo-saludo.png" alt="Pipo, tu compañero de aventuras" /></div>
            <div className="cib20-dashboard-pipo-caption">✿ Pipo, tu compañero de aventuras</div>
          </div>
        </aside>
      </div>

      <footer className="guardian-dashboard-footer cib20-dashboard-footer">
        <span>Portal del Guardián <i>•</i> CiberHéroes</span>
        <span>© 2025 CiberHéroes. Infancia digital protegida.</span>
      </footer>
    </main>
  );
}
