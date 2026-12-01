import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import {
  changeChildPin,
  getApiErrorMessage,
  getChildLessons,
  getChildSession,
  loginChild,
  selectChildFamily
} from '../services/api.js';
import ChildHeroPage from './ChildHeroPage.jsx';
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
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmationPin, setShowConfirmationPin] = useState(false);
  const [lessons, setLessons] = useState([]);
  const [spaceTab, setSpaceTab] = useState('adventures');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkAttempt, setCheckAttempt] = useState(0);

  const clearChildData = useCallback(() => {
    setProfile(null);
    setProfiles([]);
    setSelectedProfile(null);
    setPin('');
    setNewPin('');
    setConfirmationPin('');
    setLessons([]);
    setSpaceTab('adventures');
  }, []);

  const showValidatedSession = useCallback(async (nextProfile) => {
    setProfile(nextProfile);
    if (nextProfile.mustChangePin) {
      setLessons([]);
      setPhase('change-pin');
      return;
    }

    try {
      const result = await getChildLessons();
      setLessons(result);
      setSpaceTab('adventures');
      setPhase('space');
      setMessage('');
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        clearChildData();
        setPhase('family');
        setMessage('Tu sesión ya no está vigente. Ingresa de nuevo para continuar.');
        return;
      }
      setMessage('No pudimos cargar tus aventuras. Reintenta en un momento.');
      setPhase('session-error');
    }
  }, [clearChildData]);

  useEffect(() => {
    let active = true;

    async function restoreChildSession() {
      try {
        const result = await getChildSession();
        if (!active) return;
        await showValidatedSession(result.profile);
      } catch (error) {
        if (!active) return;
        if (error.status === 401 || error.status === 403) {
          clearChildData();
          setPhase('family');
          setMessage(
            error.code === 'SESSION_EXPIRED'
              ? 'Tu sesión venció. Ingresa de nuevo con tu código familiar.'
              : ''
          );
          return;
        }
        setMessage('No pudimos comprobar tu sesión. Reintenta en un momento.');
        setPhase('session-error');
      }
    }

    restoreChildSession();
    return () => {
      active = false;
    };
  }, [checkAttempt, clearChildData, showValidatedSession]);

  async function handleFamilySubmit(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage('');

    try {
      const result = await selectChildFamily({ familyCode });
      setProfiles(result.profiles);
      setSelectedProfile(null);
      setPhase(result.profiles.length ? 'profiles' : 'empty');
    } catch (error) {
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
      await loginChild({ profileId: selectedProfile.id, pin });
      setPin('');
      const result = await getChildSession();
      await showValidatedSession(result.profile);
    } catch (error) {
      if (error.status === 401 && error.code !== 'INVALID_CREDENTIALS') {
        clearChildData();
        setPhase('family');
        setMessage('La selección venció. Ingresa nuevamente el código familiar.');
      } else if (!error.status || error.status >= 500) {
        setMessage('No pudimos comprobar tu acceso. Reintenta en un momento.');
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
      await changeChildPin({ newPin, confirmationPin });
      setNewPin('');
      setConfirmationPin('');
      const result = await getChildSession();
      await showValidatedSession(result.profile);
    } catch (error) {
      if (
        error.status === 401 ||
        error.code === 'TEMPORARY_PIN_EXPIRED' ||
        error.code === 'SESSION_UPDATE_FAILED'
      ) {
        clearChildData();
        setPhase('family');
        setMessage(getApiErrorMessage(
          error,
          'Tu sesión ya no es válida. Ingresa de nuevo con tu PIN.'
        ));
      } else if (!error.status || error.status >= 500) {
        setMessage('No pudimos comprobar tu acceso. Reintenta en un momento.');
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
              onClick={() => setCheckAttempt((attempt) => attempt + 1)}
            >
              Reintentar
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
        <form className="guardian-form" onSubmit={handleFamilySubmit}>
          <div className="guardian-field">
            <label htmlFor="child-family-code">Código familiar</label>
            <input
              className="guardian-input"
              id="child-family-code"
              name="familyCode"
              autoComplete="off"
              maxLength={8}
              value={familyCode}
              onChange={(event) => setFamilyCode(event.target.value.toUpperCase())}
              disabled={isSubmitting}
              required
            />
          </div>
          <button className="button button-primary guardian-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Buscando…' : 'Continuar'}
          </button>
          {message && <p className="guardian-error" role="alert">{message}</p>}
        </form>
      </section>
    );
  }

  if (phase === 'profiles' || phase === 'empty') {
    return (
      <section className="guardian-register child-access-page">
        <button className="back-button" type="button" onClick={() => setPhase('family')}>← Cambiar código</button>
        <p className="eyebrow"><span /> ELIGE TU PERFIL</p>
        <h1 className="form-title">¿Quién eres?</h1>
        {phase === 'empty' ? (
          <div className="guardian-form">
            <p className="guardian-hint">Todavía no hay perfiles activos en esta familia. Pide ayuda a tu Guardián.</p>
            <button className="button button-secondary" type="button" onClick={onExit}>Volver a los roles</button>
          </div>
        ) : (
          <div className="child-profile-options" role="group" aria-label="Perfiles infantiles">
            {profiles.map((item) => (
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
                <span className="role-art" aria-hidden="true">🛡️</span>
                <span className="role-copy"><strong>{item.nickname}</strong><span>Este es mi perfil</span></span>
              </button>
            ))}
          </div>
        )}
        {message && <p className="guardian-error" role="alert">{message}</p>}
      </section>
    );
  }

  if (phase === 'pin') {
    return (
      <section className="guardian-register child-access-page">
        <button className="back-button" type="button" onClick={() => setPhase('profiles')}>← Elegir otro perfil</button>
        <p className="eyebrow"><span /> HOLA, {selectedProfile.nickname.toUpperCase()}</p>
        <h1 className="form-title">Ingresa tu PIN</h1>
        <form className="guardian-form" onSubmit={handleLogin}>
          <div className="guardian-field">
            <label htmlFor="child-pin">PIN de seis dígitos</label>
            <input
              className="guardian-input"
              id="child-pin"
              name="pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="current-password"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
              disabled={isSubmitting}
              required
            />
          </div>
          <button className="button button-primary guardian-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Entrando…' : 'Entrar a mi aventura'}
          </button>
          {message && <p className="guardian-error" role="alert">{message}</p>}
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
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="new-password"
                value={newPin}
                onChange={(event) => setNewPin(event.target.value.replace(/\D/g, ''))}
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
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="new-password"
                value={confirmationPin}
                onChange={(event) => setConfirmationPin(event.target.value.replace(/\D/g, ''))}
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
          {message && <p className="guardian-error" role="alert">{message}</p>}
          <button className="button button-secondary" type="button" onClick={onExit} disabled={isSubmitting}>
            Cerrar sesión
          </button>
        </form>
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
              <button className="button button-primary" type="button" aria-pressed="true">
                Mis aventuras
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setSpaceTab('hero')}
              >
                Mi héroe
              </button>
              <button className="button button-secondary" type="button" onClick={onExit}>
                Cerrar sesión
              </button>
            </div>
          </div>
          <div className="child-lesson-list" aria-label="Aventuras disponibles">
            {lessons.map((lesson) => (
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
