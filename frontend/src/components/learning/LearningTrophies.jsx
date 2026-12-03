import { useEffect, useState } from 'react';
import { Gem, LockKeyhole, Medal, RefreshCw, ShieldCheck, Star, Trophy } from 'lucide-react';
import { getChildAchievements, getChildProgress } from '../../services/api.js';
import './LearningTrophies.css';

export default function LearningTrophies({ onAccessError }) {
  const [request, setRequest] = useState(0);
  const [room, setRoom] = useState({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadRoom() {
      try {
        const [{ achievements }, { progress }] = await Promise.all([
          getChildAchievements({ signal }),
          getChildProgress({ signal })
        ]);
        if (signal.aborted) return;

        if (!Array.isArray(achievements) || !Array.isArray(progress?.completedLevelIds)) {
          throw new Error('INVALID_TROPHY_ROOM');
        }
        setRoom({ status: 'ready', achievements, progress });
      } catch (error) {
        if (signal.aborted) return;
        if (error.status === 401 || (error.status === 403 && error.code === 'PIN_CHANGE_REQUIRED')) {
          setRoom({ status: 'session' });
          await onAccessError(error, () => !signal.aborted);
          if (!signal.aborted) setRoom({ status: 'error' });
          return;
        }
        setRoom({ status: 'error' });
      }
    }

    void loadRoom();
    return () => controller.abort();
  }, [request, onAccessError]);

  function reload() {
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
        {ready && (
          <button type="button" className="trophy-room-refresh" onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" /> Actualizar
          </button>
        )}
      </header>

      {status === 'loading' && <p className="trophy-room-notice" role="status">Cargando tus trofeos…</p>}
      {status === 'session' && <p className="trophy-room-notice" role="status">Comprobando tu sesión…</p>}
      {status === 'error' && (
        <div className="trophy-room-notice">
          <p role="alert">No pudimos cargar tus trofeos. Inténtalo de nuevo.</p>
          <button type="button" className="learning-button-purple" onClick={reload}>Reintentar</button>
        </div>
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
