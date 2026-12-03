import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { getGuardianProfileProgress } from '../services/api.js';
import './GuardianProgressPanel.css';

function readProgress(result, profileId) {
  const progress = result?.progress;
  if (
    result?.profile?.id !== profileId ||
    !Number.isInteger(progress?.xp) ||
    progress.xp < 0 ||
    !Array.isArray(progress.completedLevelIds) ||
    !Array.isArray(progress.modules) ||
    !progress.modules.every(module =>
      typeof module?.id === 'string' &&
      typeof module.title === 'string' &&
      Number.isInteger(module.completedLevels) &&
      Number.isInteger(module.totalLevels) &&
      module.completedLevels >= 0 &&
      module.totalLevels >= module.completedLevels
    )
  ) {
    throw new Error('INVALID_PROGRESS_RESPONSE');
  }
  return progress;
}

export default function GuardianProgressPanel({
  profile,
  avatar,
  onClose,
  onSessionExpired,
  onProfileUnavailable
}) {
  const { id: profileId, nickname } = profile;
  const heading = useRef(null);
  const retryButton = useRef(null);
  const [result, setResult] = useState({ status: 'loading' });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadProgress() {
      try {
        const response = await getGuardianProfileProgress(profileId, { signal });
        if (!signal.aborted) {
          const progress = readProgress(response, profileId);
          const button = retryButton.current;
          if (button && button.ownerDocument.activeElement === button) {
            heading.current?.focus();
          }
          setResult({ status: 'ready', progress });
        }
      } catch (error) {
        if (signal.aborted) return;
        if (error.status === 401) {
          onSessionExpired();
          return;
        }
        if (error.status === 404 && error.code === 'PROFILE_NOT_FOUND') {
          onProfileUnavailable(profileId);
          return;
        }
        setResult({ status: 'error' });
      }
    }

    void loadProgress();
    return () => controller.abort();
  }, [onProfileUnavailable, onSessionExpired, profileId, retry]);

  function retryProgress() {
    if (result.status !== 'error') return;
    setResult({ status: 'retrying' });
    setRetry(previous => previous + 1);
  }

  const progress = result.progress;
  const retrying = result.status === 'retrying';
  return (
    <section className="guardian-progress-panel" aria-labelledby="guardian-progress-heading">
      <div className="guardian-progress-header">
        <div className="guardian-progress-profile">
          <div className={`guardian-progress-avatar ${avatar.tone}`}>
            <img src={avatar.image} alt="" />
          </div>
          <h3 id="guardian-progress-heading" ref={heading} tabIndex={-1}>
            Progreso de {nickname}
          </h3>
        </div>
        <button className="guardian-progress-button" type="button" onClick={onClose}>Cerrar progreso</button>
      </div>

      {(result.status === 'loading' || retrying) && <p role="status">Cargando progreso…</p>}
      {(result.status === 'error' || retrying) && (
        <div>
          {result.status === 'error' && <p role="alert">No pudimos cargar el progreso. Inténtalo de nuevo.</p>}
          <button
            className="guardian-progress-button"
            type="button"
            ref={retryButton}
            aria-disabled={retrying}
            onClick={retryProgress}
          >
            <RefreshCw size={16} aria-hidden="true" /> Reintentar
          </button>
        </div>
      )}
      {progress && (
        <>
          <p className="guardian-progress-xp"><strong>{progress.xp} XP</strong> acumulados</p>
          {progress.xp === 0 && progress.completedLevelIds.length === 0 && (
            <p className="guardian-progress-empty">Sin actividad</p>
          )}
          {progress.modules.length > 0 && (
            <ul className="guardian-progress-modules" aria-label="Avance por módulo">
              {progress.modules.map(module => (
                <li key={module.id}>
                  <strong>{module.title}</strong>
                  <span>{module.completedLevels} de {module.totalLevels} niveles aprobados</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
