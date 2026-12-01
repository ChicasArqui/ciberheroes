import { useEffect, useState } from 'react';
import {
    getGuardianAuthProviders,
    loginGuardian,
    requestGuardianPasswordReset
} from '../services/api.js';
import SecurityChallenge from '../components/SecurityChallenge.jsx';
import './GuardianRegisterPage.css';

export default function GuardianLoginPage({ onRegister, onAuthenticated }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [formMessage, setFormMessage] = useState('');
    const [challenge, setChallenge] = useState(null);
    const [challengeToken, setChallengeToken] = useState('');
    const [challengeAttempt, setChallengeAttempt] = useState(0);
    const [recoveringPassword, setRecoveringPassword] = useState(false);
    const [providers, setProviders] = useState({});
    const [resetSubmitted, setResetSubmitted] = useState(false);

    useEffect(() => {
        Promise.resolve(getGuardianAuthProviders())
            .then(setProviders)
            .catch(() => setProviders({}));

        const query = window.location.hash.split('?')[1] || '';
        const oauthError = new URLSearchParams(query).get('oauthError');
        if (oauthError === 'SOCIAL_ACCOUNT_LINK_REQUIRED') {
            setFormMessage('Esta cuenta ya existe. Inicia sesión con correo y contraseña; no vinculamos cuentas automáticamente.');
        } else if (oauthError) {
            setFormMessage('No pudimos iniciar sesión con ese proveedor. Inténtalo de nuevo.');
        }
    }, []);

    async function handlePasswordResetRequest(event) {
        event.preventDefault();
        setIsSubmitting(true);
        setFormMessage('');

        try {
            await requestGuardianPasswordReset(email);
            setResetSubmitted(true);
        } catch (error) {
            if (error.code === 'EMAIL_SERVICE_UNAVAILABLE') {
                setFormMessage('La recuperación aún no está habilitada. El servidor necesita configurar el envío mediante Gmail.');
            } else if (error.code === 'TOO_MANY_REQUESTS') {
                const minutes = Math.max(1, Math.ceil(error.retryAfter / 60) || 1);
                setFormMessage(`Demasiadas solicitudes. Vuelve a intentarlo en ${minutes} min.`);
            } else {
                setFormMessage('No pudimos procesar la solicitud. Inténtalo más tarde.');
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setIsSubmitting(true);
        setFormMessage('');

        try {
            await loginGuardian({ email, password, ...(challengeToken ? { challengeToken } : {}) });
            setChallenge(null);
            setChallengeToken('');
            setPassword('');
            setShowPassword(false);
            setIsSubmitting(false);
            onAuthenticated?.();
        } catch (error) {
            if (error.code === 'CHALLENGE_REQUIRED' && error.challenge) {
                setChallenge(error.challenge);
                setFormMessage('Necesitamos una comprobación de seguridad para continuar.');
            } else if (error.code === 'INVALID_CREDENTIALS') {
                setFormMessage('Correo o contraseña incorrectos.');
            } else if (error.code === 'INVALID_INPUT') {
                setFormMessage('Ingresa un correo válido y tu contraseña.');
            } else if (error.code === 'TOO_MANY_REQUESTS') {
                const minutes = Math.max(1, Math.ceil(error.retryAfter / 60) || 1);
                setFormMessage(`Demasiados intentos. Vuelve a intentarlo en ${minutes} min.`);
            } else {
                setFormMessage('No pudimos iniciar sesión. Inténtalo más tarde.');
            }

            setChallengeToken('');
            setChallengeAttempt(value => value + 1);
            setIsSubmitting(false);
            return;
        }
        setIsSubmitting(false);
    }

    return (
        <section className="guardian-register">
            <h1 className="form-title">
                {recoveringPassword ? 'Recupera tu contraseña' : 'Inicia sesión como Guardián'}
            </h1>

            {recoveringPassword ? (
                resetSubmitted ? (
                    <div className="guardian-form">
                        <p className="guardian-message" role="status">
                            Si el correo está registrado, recibirás instrucciones para restablecer tu contraseña.
                        </p>
                        <button
                            className="button button-secondary"
                            type="button"
                            onClick={() => {
                                setRecoveringPassword(false);
                                setResetSubmitted(false);
                                setFormMessage('');
                            }}
                        >
                            Volver al inicio de sesión
                        </button>
                    </div>
                ) : (
                    <form className="guardian-form" onSubmit={handlePasswordResetRequest}>
                        <p className="guardian-hint">
                            Ingresa el correo de tu cuenta. Si está registrado, te enviaremos un enlace seguro.
                        </p>
                        <div className="guardian-field">
                            <label htmlFor="reset-email">Tu correo electrónico</label>
                            <input
                                className="guardian-input"
                                id="reset-email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                disabled={isSubmitting}
                                required
                            />
                        </div>
                        <button
                            className="button button-primary guardian-submit"
                            type="submit"
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? 'Enviando…' : 'Enviar enlace de recuperación'}
                        </button>
                        {formMessage && <p className="guardian-message" role="status">{formMessage}</p>}
                        <button
                            className="button button-secondary"
                            type="button"
                            onClick={() => {
                                setRecoveringPassword(false);
                                setFormMessage('');
                            }}
                        >
                            Volver al inicio de sesión
                        </button>
                    </form>
                )
            ) : (
            <form className="guardian-form" onSubmit={handleSubmit}>
                <div className="guardian-field">
                    <label htmlFor="login-email">Tu correo electrónico</label>
                    <input
                        className="guardian-input"
                        id="login-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(event) => {
                            setEmail(event.target.value);
                            setChallenge(null);
                            setChallengeToken('');
                        }}
                        disabled={isSubmitting}
                        required
                    />
                </div>

                <div className="guardian-field">
                    <label htmlFor="login-password">Tu contraseña</label>
                    <div className="guardian-password-control">
                        <input
                            className="guardian-input"
                            id="login-password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            disabled={isSubmitting}
                            required
                        />
                        <button
                            className="guardian-password-toggle"
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                            aria-pressed={showPassword}
                        >
                            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                                <circle cx="12" cy="12" r="3" />
                                {showPassword && <path d="M3 3l18 18" />}
                            </svg>
                        </button>
                    </div>
                </div>

                <button
                    className="guardian-text-button"
                    type="button"
                    onClick={() => {
                        setRecoveringPassword(true);
                        setFormMessage('');
                        setChallenge(null);
                        setChallengeToken('');
                    }}
                >
                    ¿Olvidaste tu contraseña?
                </button>

                {challenge && <SecurityChallenge
                    key={challengeAttempt}
                    config={challenge}
                    onToken={setChallengeToken}
                />}

                <button
                    className="button button-primary guardian-submit"
                    type="submit"
                    disabled={isSubmitting || Boolean(challenge && !challengeToken)}
                >
                    {isSubmitting ? 'Ingresando…' : 'Iniciar sesión'}
                </button>

                {formMessage && (
                    <p className="guardian-message" role="status">
                        {formMessage}
                    </p>
                )}

                <button
                    className="button button-secondary"
                    type="button"
                    onClick={onRegister}
                >
                    Crear cuenta de Guardián
                </button>
                <div className="guardian-social-auth" aria-label="Otras formas de iniciar sesión">
                    {[
                        { name: 'google', label: 'Google', available: providers.google },
                        { name: 'facebook', label: 'Facebook', available: providers.facebook },
                    ].map(({ name, label, available }) => (
                        available ? (
                            <a
                                className="button button-secondary"
                                href={`/api/auth/${name}`}
                                key={name}
                            >
                                Continuar con {label}
                            </a>
                        ) : (
                            <button
                                className="button button-secondary"
                                type="button"
                                disabled
                                key={name}
                            >
                                {label} no configurado
                            </button>
                        )
                    ))}
                </div>
            </form>
            )}
        </section>
    );
}
