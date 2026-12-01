import { useState } from 'react';
import { FamilyLookupError, lookupFamily } from '../services/familyService';
import Brand from '../components/Brand.jsx';
import pipo from '../assets/pipo.jpeg';
import '../styles/ChildAccess.css';

const errorMessages = new Map([
  ['empty', 'Escribe el código de tu familia.'],
  ['not-found', 'No encontramos una familia con ese código. Revísalo con tu Guardián e inténtalo de nuevo.'],
  ['connection', 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.'],
  ['rate-limited', 'Has hecho demasiados intentos. Espera un momento antes de volver a buscar.'],
  ['server', 'La búsqueda no está disponible en este momento. Inténtalo de nuevo en un momento.'],
  ['malformed', 'Recibimos una respuesta inesperada al buscar tu equipo. Inténtalo de nuevo.']
]);

export default function FamilyLookup({ onSuccess, onChangeRole }) {
  const [familyCode, setFamilyCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();

    const code = familyCode.trim().toUpperCase();

    if (!code) {
      setError('empty');
      return;
    }

    setLoading(true);
    setError('');

    let profiles;
    try {
      profiles = await lookupFamily(code);
    } catch (error) {
      setError(error instanceof FamilyLookupError ? error.kind : 'server');
      return;
    } finally {
      setLoading(false);
    }

    onSuccess(profiles);
  }

  return (
    <div className="child-access">
      <header className="site-header child-header">
        <Brand />
        <span className="child-header-label">Para familias</span>
      </header>

      <div className="child-layout">
        <main className="child-content">
          <button type="button" className="back-button child-back-button" onClick={onChangeRole}>← Cambiar de rol</button>

          <nav className="child-steps" aria-label="Progreso">
            <strong aria-current="step">1. Tu familia</strong>
            <span aria-hidden="true">›</span>
            <span>2. Tu perfil</span>
            <span aria-hidden="true">›</span>
            <span>3. Tu PIN</span>
          </nav>

          <h1 className="form-title">¡Busquemos<br />a tu equipo!</h1>

          <p className="form-intro child-description">
            Escribe el código de tu familia para encontrar
            tu perfil de CiberHéroe
          </p>

          <form onSubmit={handleSubmit} className="child-form">
            <label htmlFor="family-code">Código de tu familia</label>

            <input
              id="family-code"
              value={familyCode}
              onChange={(event) => setFamilyCode(event.target.value)}
              placeholder="Escribe tu código"
              autoComplete="off"
              spellCheck={false}
              disabled={loading}
              aria-invalid={error === 'empty' || error === 'not-found'}
              aria-describedby={error ? 'family-error' : undefined}
            />

            {error && (
              <p id="family-error" role="alert" className="child-error">
                {errorMessages.get(error)}
              </p>
            )}

            <button className="button button-primary" type="submit" disabled={loading}>
              {loading ? 'Buscando...' : 'Encontrar mi perfil →'}
            </button>
          </form>

          <div className="child-help">
            <strong>ⓘ ¿Dónde encuentro mi código?</strong>
            <p>
              Pídeselo a tu Guardián. Si estás en clase,
              tu profe puede ayudarte
            </p>
          </div>
        </main>

        <aside className="child-illustration">
          <div className="child-pipo-background">
            <img src={pipo} alt="Pipo, la mascota de CiberHéroes" />
          </div>

          <div className="child-speech">
            <strong>Vamos paso a paso.</strong>
            <p>Tu Guardián tiene el código.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
