import { useState } from 'react';
import { resetGuardianPassword } from '../services/api.js';
import './GuardianRegisterPage.css';

export default function GuardianPasswordResetPage({ token, onLogin }) {
    const [password, setPassword] = useState('');
    const [confirmationPassword, setConfirmationPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [message, setMessage] = useState('');
    const [isComplete, setIsComplete] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        setIsSubmitting(true);
        setMessage('');
        try {
            await resetGuardianPassword({ token, password, confirmationPassword });
            setIsComplete(true);
        } catch (error) {
            if (error.code === 'INVALID_INPUT') {
                setMessage('Revisa la contraseña: debe tener 15 caracteres, mayúscula, minúscula y símbolo; ambas deben coincidir.');
            } else if (error.code === 'INVALID_OR_EXPIRED_RESET_TOKEN') {
                setMessage('Este enlace ya se utilizó o venció. Solicita uno nuevo desde el inicio de sesión.');
            } else {
                setMessage('No pudimos actualizar la contraseña. Inténtalo más tarde.');
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <section className="guardian-register">
            <h1 className="form-title">Crea una nueva contraseña</h1>
            {isComplete ? (
                <div className="guardian-form">
                    <p className="guardian-message" role="status">
                        La contraseña se actualizó. Ya puedes iniciar sesión.
                    </p>
                    <button className="button button-primary" type="button" onClick={onLogin}>
                        Ir al inicio de sesión
                    </button>
                </div>
            ) : (
                <form className="guardian-form" onSubmit={handleSubmit}>
                    <div className="guardian-field">
                        <label htmlFor="new-password">Nueva contraseña</label>
                        <input
                            className="guardian-input"
                            id="new-password"
                            type="password"
                            autoComplete="new-password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            disabled={isSubmitting || !token}
                            required
                        />
                    </div>
                    <div className="guardian-field">
                        <label htmlFor="confirm-new-password">Confirma tu nueva contraseña</label>
                        <input
                            className="guardian-input"
                            id="confirm-new-password"
                            type="password"
                            autoComplete="new-password"
                            value={confirmationPassword}
                            onChange={(event) => setConfirmationPassword(event.target.value)}
                            disabled={isSubmitting || !token}
                            required
                        />
                    </div>
                    <p className="guardian-hint">
                        Usa al menos 15 caracteres, con mayúscula, minúscula y símbolo.
                    </p>
                    {!token && (
                        <p className="guardian-error" role="alert">
                            El enlace no contiene un token válido. Solicita uno nuevo.
                        </p>
                    )}
                    {message && <p className="guardian-error" role="alert">{message}</p>}
                    <button
                        className="button button-primary guardian-submit"
                        type="submit"
                        disabled={isSubmitting || !token}
                    >
                        {isSubmitting ? 'Actualizando…' : 'Actualizar contraseña'}
                    </button>
                    <button className="button button-secondary" type="button" onClick={onLogin}>
                        Volver al inicio de sesión
                    </button>
                </form>
            )}
        </section>
    );
}
