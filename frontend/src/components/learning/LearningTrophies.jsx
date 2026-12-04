import { useEffect, useState } from 'react';
import { Gem, LockKeyhole, Medal, RefreshCw, ShieldCheck, Star, Trophy } from 'lucide-react';
import { getChildAchievements, getChildProgress } from '../../services/api.js';
import './LearningTrophies.css';

const maxSnapshotReads = 3;

function isAccessError(error) {
  return error?.status === 401 || (error?.status === 403 && error.code === 'PIN_CHANGE_REQUIRED');
}

async function readTrophyEndpoint(read, signal) {
  try {
    return { value: await read({ signal }) };
  } catch (error) {
    if (isAccessError(error)) throw error;
    // La otra consulta todavía puede detectar que la sesión cambió.
    return { failed: true, error };
  }
}

async function loadTrophySnapshot(signal) {
  for (let read = 0; read < maxSnapshotReads; read += 1) {
    const results = await Promise.all([
      readTrophyEndpoint(getChildAchievements, signal),
      readTrophyEndpoint(getChildProgress, signal)
    ]);
    if (signal.aborted) return null;

    const failure = results.find(result => result.failed);
    if (failure) throw failure.error;

    const [{ value: trophies }, { value: totals }] = results;
    if (!Array.isArray(trophies.achievements) || !Array.isArray(totals.progress?.completedLevelIds) ||
        !trophies.revision || !totals.revision) {
      throw new Error('INVALID_TROPHY_ROOM');
    }
    if (trophies.revision === totals.revision) {
      return { achievements: trophies.achievements, progress: totals.progress };
    }
  }

  throw new Error('PROGRESS_CHANGED_DURING_LOAD');
}

export default function LearningTrophies({ onAccessError }) {
  const [request, setRequest] = useState(0);
  const [room, setRoom] = useState({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let active = true;

    async function loadRoom() {
      try {
        const snapshot = await loadTrophySnapshot(signal);
        if (active) setRoom({ status: 'ready', ...snapshot });
      } catch (error) {
        if (!active) return;
        if (isAccessError(error)) {
          controller.abort();
          setRoom({ status: 'session' });
          await onAccessError(error, () => active);
          if (active) setRoom({ status: 'error' });
          return;
        }
        setRoom({ status: 'error' });
      }
    }

    void loadRoom();
    return () => {
      active = false;
      controller.abort();
    };
  }, [request, onAccessError]);

  function reload() {
    if (status === 'loading' || status === 'session') return;
    setRoom({ status: 'loading' });
    setRequest(value => value + 1);
  }

  const { status, achievements, progress } = room;
  const ready = status === 'ready';
  const obtained = ready ? achievements.filter(achievement => achievement.unlocked).length : 0;

  return (
    <section className="trophy-room" aria-labelledby="trophy-room-title" aria-busy={status === 'loading'}>
      <header className="trophy-room-heading">
        <div className="trophy-room-title">
          <span className="trophy-room-emblem"><Trophy aria-hidden="true" /></span>
          <h1 id="trophy-room-title">Sala de Trofeos</h1>
        </div>
        <button
          type="button"
          className="trophy-room-refresh"
          aria-disabled={status === 'loading' || status === 'session'}
          onClick={reload}
        >
          <RefreshCw size={16} aria-hidden="true" /> {status === 'error' ? 'Reintentar' : 'Actualizar'}
        </button>
      </header>

      {status === 'loading' && <p className="trophy-room-notice" role="status">Cargando tus trofeos…</p>}
      {status === 'session' && <p className="trophy-room-notice" role="status">Comprobando tu sesión…</p>}
      {status === 'error' && (
        <p className="trophy-room-notice" role="alert">No pudimos cargar tus trofeos. Inténtalo de nuevo.</p>
      )}

      {ready && (
        <>
          <dl className="trophy-room-summary" aria-label="Tu progreso">
            <div><Star aria-hidden="true" /><dt>Experiencia</dt><dd>{progress.xp} XP</dd></div>
            <div><Gem aria-hidden="true" /><dt>Gemas</dt><dd>{progress.gems}</dd></div>
            <div><ShieldCheck aria-hidden="true" /><dt>Niveles completados</dt><dd>{progress.completedLevelIds.length}</dd></div>
          </dl>

          {achievements.length === 0 ? (
            <p className="trophy-room-notice" role="status">Todavía no hay trofeos disponibles.</p>
          ) : (
            <>
              <h2 className="trophy-room-count">{obtained} de {achievements.length} trofeos obtenidos</h2>
              {obtained === 0 && <p className="trophy-room-help">Completa las misiones indicadas para ganar tu primer trofeo.</p>}
              <ul className="trophy-room-grid" aria-label="Trofeos">
                {achievements.map(({ id, title, conditionLabel, unlocked }) => (
                  <li className="trophy-room-card" key={id} data-unlocked={unlocked}>
                    <div className="trophy-card-top">
                      <span className="trophy-card-medal">
                        {unlocked ? <Medal aria-hidden="true" /> : <LockKeyhole aria-hidden="true" />}
                      </span>
                      <span className="trophy-card-state">{unlocked ? 'Obtenido' : 'Pendiente'}</span>
                    </div>
                    <h3>{title}</h3>
                    <p>{conditionLabel}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
