import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import {
  changeChildPin,
  getApiErrorMessage,
  getChildLessons,
  getChildSession,
  loginChild,
  logoutChild,
  selectChildFamily
} from '../services/api.js';
import ChildHeroPage from './ChildHeroPage.jsx';
import { findChildAvatar } from '../services/childAvatars.js';
import './ChildAccessPage.css';

export default function ChildAccessPage({ onExit }) {
  const [phase, setPhase] = useState('checking');
  const [profile, setProfile] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [familyCode, setFamilyCode] = useState('');
  const [pin, setPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmationPin, setConfirmationPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmationPin, setShowConfirmationPin] = useState(false);
  const [lessons, setLessons] = useState([]);
  const [spaceTab, setSpaceTab] = useState('adventures');
  const [lessonsStatus, setLessonsStatus] = useState('idle');
  const [lessonsError, setLessonsError] = useState('');
  const [message, setMessage] = useState('');
  const [familyCodeInvalid, setFamilyCodeInvalid] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [recoveryAction, setRecoveryAction] = useState(null);
  const [checkAttempt, setCheckAttempt] = useState(0);
  const confirmationHeadingRef = useRef(null);
  const logoutInFlightRef = useRef(false);
  const pendingConfirmationRef = useRef(false);

  const clearChildData = useCallback(() => {
    pendingConfirmationRef.current = false;
    setProfile(null);
    setProfiles([]);
    setSelectedProfile(null);
    setPin('');
    setShowPin(false);
    setNewPin('');
    setConfirmationPin('');
    setShowNewPin(false);
    setShowConfirmationPin(false);
    setLessons([]);
    setSpaceTab('adventures');
    setLessonsStatus('idle');
    setLessonsError('');
  }, []);

  const showValidatedSession = useCallback((nextProfile, { showConfirmation = true } = {}) => {
    pendingConfirmationRef.current = false;
    setMessage('');
    setProfile(nextProfile);
    setLessons([]);
    setLessonsStatus('idle');
    setLessonsError('');

    if (nextProfile.mustChangePin) {
      setPhase('change-pin');
      return;
    }

    setMessage('');
    setPhase(showConfirmation ? 'confirmed' : 'space');
  }, []);

  const returnToFamilyAfterLogout = useCallback(async (source, fallbackMessage = '') => {
    if (logoutInFlightRef.current) return;

    logoutInFlightRef.current = true;
    setIsRetrying(true);

    try {
      try {
        await logoutChild();
      } catch (error) {
        if (
          error.status !== 401 ||
          error.code !== 'CHILD_AUTHENTICATION_REQUIRED'
        ) {
          throw error;
        }
      }
      clearChildData();
      setFamilyCode('');
      setFamilyCodeInvalid(false);
      setRecoveryAction(null);
      setPhase('family');
      setMessage(fallbackMessage);
    } catch {
      setRecoveryAction(`logout-${source}`);
      if (source !== 'lessons') {
        setMessage('No se pudo cerrar la sesión. Reintenta para volver al acceso familiar.');
        setPhase('session-error');
        return;
      }
      setLessonsError('No se pudo cerrar la sesión. Reintenta para volver al acceso familiar.');
      setLessonsStatus('error');
    } finally {
      logoutInFlightRef.current = false;
      setIsRetrying(false);
    }
  }, [clearChildData]);

  const loadLessons = useCallback(async () => {
    setLessonsStatus('loading');
    setLessonsError('');

    try {
      const result = await getChildLessons();
      setLessons(result);
      setLessonsStatus(result.length ? 'success' : 'empty');
      setSpaceTab('adventures');
      setPhase('space');
      setMessage('');
    } catch (error) {
      if (error.status === 403 && error.code === 'PIN_CHANGE_REQUIRED') {
        try {
          const session = await getChildSession();
          if (session.profile.mustChangePin) {
            setProfile(session.profile);
            setLessons([]);
            setLessonsStatus('idle');
            setLessonsError('');
            setMessage('Por seguridad, cambia tu PIN temporal antes de entrar a tus aventuras.');
            setPhase('change-pin');
            return;
          }
        } catch (sessionError) {
          if (sessionError.status === 401 && sessionError.code === 'SESSION_EXPIRED') {
            clearChildData();
            setFamilyCode('');
            setFamilyCodeInvalid(false);
            setPhase('family');
            setMessage(getApiErrorMessage(sessionError, 'Tu sesión venció. Ingresa de nuevo con tu código familiar.'));
            return;
          }
        }
      }

      if (error.status === 401 && error.code === 'CHILD_AUTHENTICATION_REQUIRED') {
        clearChildData();
        setFamilyCode('');
        setFamilyCodeInvalid(false);
        setPhase('family');
        setMessage('');
        return;
      }

      if (error.status === 401 && error.code === 'SESSION_EXPIRED') {
        clearChildData();
        setFamilyCode('');
        setFamilyCodeInvalid(false);
        setPhase('family');
        setMessage(getApiErrorMessage(error, 'Tu sesión venció. Ingresa de nuevo con tu código familiar.'));
        return;
      }

      if (error.status === 403) {
        await returnToFamilyAfterLogout(
          'lessons',
          getApiErrorMessage(error, 'No tienes permiso para acceder a estas aventuras. Ingresa nuevamente.')
        );
        return;
      }

      if (error.status === 401 || error.status === 403) {
        clearChildData();
        setFamilyCode('');
        setPhase('family');
        setMessage(getApiErrorMessage(
          error,
          error.status === 403
            ? 'No tienes permiso para acceder a estas aventuras. Ingresa nuevamente.'
            : 'Tu sesión ya no está vigente. Ingresa nuevamente para continuar.'
        ));
        return;
      }

      setLessonsError(
        !error.status || error.status >= 500
          ? 'No pudimos cargar tus aventuras. Reintenta en un momento.'
          : getApiErrorMessage(error, 'No pudimos cargar tus aventuras. Reintenta en un momento.')
      );
      setLessonsStatus('error');
      setRecoveryAction('lessons');
    }
  }, [clearChildData, returnToFamilyAfterLogout]);

  const handleRecoveryRetry = useCallback(() => {
    if (isRetrying) return;

    if (recoveryAction === 'session') {
      setPhase('checking');
      setRecoveryAction(null);
      setCheckAttempt((attempt) => attempt + 1);
      return;
    }

    if (recoveryAction === 'logout-initial') {
      void returnToFamilyAfterLogout('initial');
      return;
    }

    if (recoveryAction === 'logout-lessons') {
      void returnToFamilyAfterLogout('lessons');
      return;
    }

    if (recoveryAction === 'logout-switch-profile') {
      void returnToFamilyAfterLogout('switch-profile');
      return;
    }

    if (recoveryAction === 'lessons') {
      void loadLessons();
    }
  }, [isRetrying, loadLessons, recoveryAction, returnToFamilyAfterLogout]);

  useEffect(() => {
    let active = true;

    async function restoreChildSession() {
      try {
        const result = await getChildSession();
        if (!active) return;
        const showConfirmation = pendingConfirmationRef.current;
        await showValidatedSession(result.profile, { showConfirmation });
        if (!result.profile.mustChangePin && !showConfirmation) {
          void loadLessons();
        }
      } catch (error) {
        if (!active) return;
        if (error.status === 401 && error.code === 'CHILD_AUTHENTICATION_REQUIRED') {
          clearChildData();
          setFamilyCode('');
          setFamilyCodeInvalid(false);
          setPhase('family');
          setMessage('');
          return;
        }
        if (error.status === 401 && error.code === 'SESSION_EXPIRED') {
          clearChildData();
          setFamilyCode('');
          setFamilyCodeInvalid(false);
          setPhase('family');
          setMessage(getApiErrorMessage(error, 'Tu sesión venció. Ingresa de nuevo con tu código familiar.'));
          return;
        }
        if (error.status === 403 && error.code === 'PIN_CHANGE_REQUIRED') {
          setMessage('Por seguridad, cambia tu PIN temporal antes de entrar a tus aventuras.');
          setPhase('change-pin');
          return;
        }
        if (error.status === 403) {
          await returnToFamilyAfterLogout(
            'initial',
            'No tienes permiso para continuar. Ingresa nuevamente.'
          );
          return;
        }
        if (error.status === 401 || error.status === 403) {
          clearChildData();
          setFamilyCode('');
          setPhase('family');
          setMessage(getApiErrorMessage(
            error,
            error.status === 403
              ? 'No tienes permiso para continuar. Ingresa nuevamente.'
              : 'Tu sesión ya no está vigente. Ingresa nuevamente.'
          ));
          return;
        }
        setMessage('No pudimos comprobar tu sesión. Reintenta en un momento.');
        setRecoveryAction('session');
        setPhase('session-error');
      }
    }

    restoreChildSession();
    return () => {
      active = false;
    };
  }, [checkAttempt, clearChildData, loadLessons, returnToFamilyAfterLogout, showValidatedSession]);

  useEffect(() => {
    if (phase === 'confirmed') {
      confirmationHeadingRef.current?.focus();
    }
  }, [phase]);

  function returnToFamily() {
    clearChildData();
    setFamilyCode('');
    setFamilyCodeInvalid(false);
    setMessage('');
    setPhase('family');
  }

  function returnToProfiles() {
    setSelectedProfile(null);
    setPin('');
    setShowPin(false);
    setMessage('');
    setPhase('profiles');
  }

  async function handleFamilySubmit(event) {
    event.preventDefault();
    const normalizedCode = familyCode.trim().toUpperCase();

    if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(normalizedCode)) {
      setFamilyCodeInvalid(true);
      setMessage('Ingresa los ocho caracteres del código familiar.');
      return;
    }
    setIsSubmitting(true);
    setFamilyCodeInvalid(false);
    setMessage('');

    try {
      const result = await selectChildFamily({ familyCode: normalizedCode });
      setProfiles(result.profiles);
      setSelectedProfile(null);
      setPhase(result.profiles.length ? 'profiles' : 'empty');
    } catch (error) {
      setFamilyCodeInvalid(true);
      setMessage(getApiErrorMessage(
        error,
        'No pudimos comprobar ese código. Inténtalo más tarde.'
      ));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage('');

    try {
      pendingConfirmationRef.current = false;
      await loginChild({ profileId: selectedProfile.id, pin });
      pendingConfirmationRef.current = true;
      setPin('');
      const result = await getChildSession();
      await showValidatedSession(result.profile);
    } catch (error) {
      if (error.resetSelection) {
        returnToFamily();
        setMessage('La selección venció. Ingresa nuevamente el código familiar.');
      } else if (error.status === 401 && error.code !== 'INVALID_CREDENTIALS') {
        clearChildData();
        setPhase('family');
        setMessage('La selección venció. Ingresa nuevamente el código familiar.');
      } else if (error.status === 403) {
        clearChildData();
        setFamilyCode('');
        setPhase('family');
        setMessage(getApiErrorMessage(error, 'No tienes permiso para continuar. Ingresa nuevamente.'));
      } else if (!error.status || error.status >= 500) {
        setMessage('No pudimos comprobar tu acceso. Reintenta en un momento.');
        setRecoveryAction('session');
        setPhase('session-error');
      } else {
        setMessage(getApiErrorMessage(
          error,
          'No pudimos iniciar sesión. Reintenta en un momento.'
        ));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePinChange(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage('');

    try {
      pendingConfirmationRef.current = false;
      await changeChildPin({ newPin, confirmationPin });
      pendingConfirmationRef.current = true;
      setNewPin('');
      setConfirmationPin('');
      const result = await getChildSession();
      await showValidatedSession(result.profile);
    } catch (error) {
      if (
        error.status === 401 ||
        error.status === 403 ||
        error.code === 'TEMPORARY_PIN_EXPIRED' ||
        error.code === 'SESSION_UPDATE_FAILED'
      ) {
        clearChildData();
        setFamilyCode('');
        setPhase('family');
        setMessage(getApiErrorMessage(
          error,
          'Tu sesión ya no es válida. Ingresa de nuevo con tu PIN.'
        ));
      } else if (!error.status || error.status >= 500) {
        setMessage('No pudimos comprobar tu acceso. Reintenta en un momento.');
        setRecoveryAction('session');
        setPhase('session-error');
      } else {
        setMessage(getApiErrorMessage(
          error,
          'No pudimos cambiar el PIN. Inténtalo nuevamente.'
        ));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function continueToLessons() {
    setPhase('space');
    // Se conserva la navegación educativa existente de main; su integración queda sujeta al acuerdo del equipo.
    void loadLessons();
  }

  function changeProfile() {
    if (window.confirm('¿Quieres cerrar esta sesión para elegir otro perfil?')) {
      void returnToFamilyAfterLogout('switch-profile');
    }
  }

  if (phase === 'checking' || phase === 'session-error') {
    return (
      <section className="guardian-register child-access-page">
        <h1 className="form-title">Un momento, CiberHéroe</h1>
        <p className="guardian-hint" role={phase === 'session-error' ? 'alert' : 'status'}>
          {phase === 'checking' ? 'Estamos comprobando tu sesión…' : message}
        </p>
        {phase === 'session-error' && (
          <div className="child-access-actions">
            <button
              className="button button-primary"
              type="button"
              onClick={handleRecoveryRetry}
              disabled={isRetrying}
            >
              {isRetrying ? 'Reintentando…' : 'Reintentar'}
            </button>
            <button className="button button-secondary" type="button" onClick={onExit}>
              Volver a los roles
            </button>
          </div>
        )}
      </section>
    );
  }

  if (phase === 'family') {
    return (
      <section className="guardian-register child-access-page">
        <button className="back-button" type="button" onClick={onExit}>← Volver a los roles</button>
        <p className="eyebrow"><span /> ACCESO CIBERHÉROE</p>
        <h1 className="form-title">¡Vamos a la aventura!</h1>
        <p className="guardian-hint">Escribe el código familiar que te compartió tu Guardián.</p>
        <form className="guardian-form" onSubmit={handleFamilySubmit} aria-busy={isSubmitting}>
          <div className="guardian-field">
            <label htmlFor="child-family-code">Código familiar</label>
            <input
              className="guardian-input"
              id="child-family-code"
              name="familyCode"
              autoComplete="off"
              autoFocus
              value={familyCode}
              onChange={(event) => setFamilyCode(event.target.value.toUpperCase())}
              aria-invalid={familyCodeInvalid}
              aria-describedby={familyCodeInvalid ? 'child-family-code-error' : undefined}
              disabled={isSubmitting}
              required
            />
          </div>
          <button className="button button-primary guardian-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Buscando…' : 'Continuar'}
          </button>
          {message && <p id="child-family-code-error" className="guardian-error" role="alert">{message}</p>}
        </form>
      </section>
    );
  }

  if (phase === 'profiles' || phase === 'empty') {
    return (
      <section className="guardian-register child-access-page">
        <button className="back-button" type="button" onClick={returnToFamily}>← Cambiar código</button>
        <p className="eyebrow"><span /> ELIGE TU PERFIL</p>
        <h1 className="form-title">¿Quién eres?</h1>
        {phase === 'empty' ? (
          <div className="guardian-form">
            <p className="guardian-hint" role="status">Todavía no hay perfiles activos en esta familia. Pide ayuda a tu Guardián.</p>
            <button className="button button-secondary" type="button" onClick={onExit}>Volver a los roles</button>
          </div>
        ) : (
          <div className="child-profile-options" role="group" aria-label="Perfiles infantiles">
            {profiles.map((item) => {
              const avatar = findChildAvatar(item.avatarId);
              return (
                <button
                  className="role-card hero"
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedProfile(item);
                    setMessage('');
                    setPhase('pin');
                  }}
                >
                  <span className="role-art" aria-hidden="true">
                    {avatar ? <img src={avatar.image} alt="" /> : '🛡️'}
                  </span>
                  <span className="role-copy"><strong>{item.nickname}</strong><span>Este es mi perfil</span></span>
                </button>
              );
            })}
          </div>
        )}
        {message && <p className="guardian-error" role="alert">{message}</p>}
      </section>
    );
  }

  if (phase === 'pin') {
    return (
      <section className="guardian-register child-access-page">
        <button className="back-button" type="button" onClick={returnToProfiles} disabled={isSubmitting}>← Elegir otro perfil</button>
        <p className="eyebrow"><span /> HOLA, {selectedProfile.nickname.toUpperCase()}</p>
        <h1 className="form-title">Ingresa tu PIN</h1>
        <form className="guardian-form" onSubmit={handleLogin}>
          <div className="guardian-field">
            <label htmlFor="child-pin">PIN de seis dígitos</label>
            <div className="child-pin-control">
              <input
                className="guardian-input"
                id="child-pin"
                name="pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                enterKeyHint="done"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="current-password"
                autoFocus
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                aria-invalid={Boolean(message)}
                aria-describedby={message ? 'child-pin-error' : undefined}
                disabled={isSubmitting}
                required
              />
              <button
                className="child-pin-visibility"
                type="button"
                onClick={() => setShowPin((visible) => !visible)}
                aria-label={showPin ? 'Ocultar PIN temporal' : 'Mostrar PIN temporal'}
                aria-pressed={showPin}
                disabled={isSubmitting}
              >
                {showPin ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
              </button>
            </div>
          </div>
          <button className="button button-primary guardian-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Entrando…' : 'Entrar a mi aventura'}
          </button>
          {message && <p id="child-pin-error" className="guardian-error" role="alert">{message}</p>}
        </form>
      </section>
    );
  }

  if (phase === 'change-pin') {
    return (
      <section className="guardian-register child-access-page">
        <p className="eyebrow"><span /> ¡HOLA, {profile.nickname.toUpperCase()}!</p>
        <h1 className="form-title">Crea tu PIN personal</h1>
        <p className="guardian-hint">Por seguridad, cambia el PIN temporal antes de entrar a tus aventuras.</p>
        <form className="guardian-form" onSubmit={handlePinChange}>
          <div className="guardian-field">
            <label htmlFor="new-child-pin">Nuevo PIN de seis dígitos</label>
            <div className="child-pin-control">
              <input
                className="guardian-input"
                id="new-child-pin"
                type={showNewPin ? 'text' : 'password'}
                inputMode="numeric"
                enterKeyHint="next"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="new-password"
                autoFocus
                value={newPin}
                onChange={(event) => setNewPin(event.target.value.replace(/\D/g, ''))}
                aria-invalid={Boolean(message)}
                aria-describedby={message ? 'new-child-pin-error' : undefined}
                disabled={isSubmitting}
                required
              />
              <button
                className="child-pin-visibility"
                type="button"
                onClick={() => setShowNewPin((visible) => !visible)}
                aria-label={showNewPin ? 'Ocultar PIN nuevo' : 'Mostrar PIN nuevo'}
                aria-pressed={showNewPin}
                disabled={isSubmitting}
              >
                {showNewPin ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
              </button>
            </div>
          </div>
          <div className="guardian-field">
            <label htmlFor="confirm-child-pin">Repite tu nuevo PIN</label>
            <div className="child-pin-control">
              <input
                className="guardian-input"
                id="confirm-child-pin"
                type={showConfirmationPin ? 'text' : 'password'}
                inputMode="numeric"
                enterKeyHint="done"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="new-password"
                value={confirmationPin}
                onChange={(event) => setConfirmationPin(event.target.value.replace(/\D/g, ''))}
                aria-invalid={Boolean(message)}
                aria-describedby={message ? 'new-child-pin-error' : undefined}
                disabled={isSubmitting}
                required
              />
              <button
                className="child-pin-visibility"
                type="button"
                onClick={() => setShowConfirmationPin((visible) => !visible)}
                aria-label={showConfirmationPin
                  ? 'Ocultar confirmación del PIN'
                  : 'Mostrar confirmación del PIN'}
                aria-pressed={showConfirmationPin}
                disabled={isSubmitting}
              >
                {showConfirmationPin
                  ? <EyeOff aria-hidden="true" size={20} />
                  : <Eye aria-hidden="true" size={20} />}
              </button>
            </div>
          </div>
          <button className="button button-primary guardian-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Guardar PIN'}
          </button>
          {message && <p id="new-child-pin-error" className="guardian-error" role="alert">{message}</p>}
          <button className="button button-secondary" type="button" onClick={onExit} disabled={isSubmitting}>
            Cerrar sesión
          </button>
        </form>
      </section>
    );
  }

  if (phase === 'confirmed') {
    return (
      <section className="guardian-register child-access-page guardian-registration-success" aria-live="polite">
        <div className="guardian-success-icon" aria-hidden="true">✓</div>
        <p className="eyebrow"><span /> ACCESO VERIFICADO</p>
        <h1
          ref={confirmationHeadingRef}
          className="form-title"
          tabIndex="-1"
        >
          ¡Acceso confirmado!
        </h1>
        <p className="guardian-intro">Identidad verificada correctamente, {profile.nickname}.</p>
        <div className="child-access-actions">
          <button className="button button-primary guardian-submit" type="button" onClick={continueToLessons}>
            Ver mis aventuras
          </button>
          <button className="button button-secondary" type="button" onClick={onExit}>
            Cerrar sesión
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="guardian-register child-access-page">
      {spaceTab === 'hero' ? (
        <ChildHeroPage
          key={profile.id}
          profile={profile}
          onBack={() => setSpaceTab('adventures')}
          onExit={onExit}
        />
      ) : (
        <>
          <div className="child-space-heading">
            <div>
              <p className="eyebrow"><span /> ¡MISIÓN LISTA!</p>
              <h1 className="form-title">¡Hola, {profile.nickname}!</h1>
              <p className="guardian-hint">Elige una aventura para seguir aprendiendo.</p>
            </div>
            <div className="child-space-actions">
              <button className="button button-primary" type="button" aria-pressed="true">Mis aventuras</button>
              <button className="button button-secondary" type="button" onClick={() => setSpaceTab('hero')}>Mi héroe</button>
              <button
                className="button button-secondary"
                type="button"
                onClick={changeProfile}
                disabled={isRetrying || lessonsStatus === 'loading'}
              >
                Cambiar perfil
              </button>
              <button className="button button-secondary" type="button" onClick={onExit} disabled={isRetrying}>
                Cerrar sesión
              </button>
            </div>
          </div>
          <div className="child-lesson-list" aria-label="Aventuras disponibles">
            {lessonsStatus === 'loading' && (
              <p className="guardian-hint" role="status">Cargando tus aventuras...</p>
            )}
            {lessonsStatus === 'error' && (
              <div className="child-access-actions">
                <p className="guardian-error" role="alert">{lessonsError}</p>
                <button
                  className="button button-primary"
                  type="button"
                  onClick={handleRecoveryRetry}
                  disabled={isRetrying}
                >
                  {isRetrying ? 'Reintentando…' : 'Reintentar'}
                </button>
              </div>
            )}
            {lessonsStatus === 'empty' && (
              <p className="guardian-hint" role="status">Todavía no hay aventuras disponibles. Vuelve pronto.</p>
            )}
            {lessonsStatus === 'success' && lessons.map((lesson) => (
              <article className="child-lesson-card" key={lesson.id}>
                <span aria-hidden="true">⭐</span>
                <div><h2>{lesson.title}</h2><p>{lesson.description}</p></div>
              </article>
            ))}
          </div>
        </>
      )}
      {message && <p className="guardian-error" role="alert">{message}</p>}
    </section>
  );
}
