
import {
  ArrowLeft,
  BookOpen,
  Star,
  Gamepad2,
  LockKeyhole,
  CheckCircle2,
  Shield
} from 'lucide-react';

import { getWorldAssets } from './worldAssets.js';

export default function LearningModule({
  module,
  busy,
  onBack,
  onOpenMission
}) {
  if (!module) return null;

  const assets = getWorldAssets(module.id);

  const total = module.levels.length;

  const completed = module.levels.filter(
    level => level.state === 'COMPLETED'
  ).length;

  const percentage = total
    ? (completed / total) * 100
    : 0;

  return (
    <section className="learning-module-page">

      <button
        type="button"
        className="learning-back-button"
        onClick={onBack}
        disabled={busy}
      >
        <ArrowLeft size={19} />
        Volver al mapa
      </button>

      <div
        className="learning-module-banner"
        style={{
          '--world-color': assets.color,
          '--world-background': assets.background
        }}
      >
        <div className="learning-module-art">
          {assets.image ? (
            <img src={assets.image} alt="" />
          ) : (
            <Shield size={65} aria-hidden="true" />
          )}
        </div>

        <div className="learning-module-title">
          <span>MUNDO DE AVENTURAS</span>
          <h1>{module.title}</h1>
          <p>{assets.description}</p>
        </div>

        <div className="learning-module-progress">
          <span>Tu progreso</span>

          <strong>
            {completed}/{total} completadas
          </strong>

          <div
            className="learning-module-track"
            role="progressbar"
            aria-label="Progreso del módulo"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(percentage)}
          >
            <div
              style={{ width: `${percentage}%` }}
            />
          </div>
        </div>
      </div>

      <div className="learning-module-heading">
        <BookOpen size={26} />
        <h2>Lecciones del módulo</h2>
      </div>

      <div className="learning-lesson-list">

        {module.levels.map((level, index) => {
          const locked = level.state === 'LOCKED';
          const done = level.state === 'COMPLETED';

          return (
            <article
              key={level.id}
              className={`learning-lesson-row ${
                locked ? 'is-locked' : ''
              }`}
            >
              <div
                className="learning-lesson-icon"
                style={{
                  background: assets.background,
                  color: assets.color
                }}
              >
                {locked ? (
                  <LockKeyhole size={32} />
                ) : done ? (
                  <CheckCircle2 size={32} />
                ) : (
                  <Gamepad2 size={32} />
                )}
              </div>

              <div className="learning-lesson-info">
                <span className="learning-lesson-tag">
                  Lección {index + 1}
                </span>

                <h3>{level.title}</h3>

                {level.objective && (
                  <p>{level.objective}</p>
                )}
              </div>

              <div className="learning-lesson-stars">
                {Array.from({ length: 5 }, (_, i) => (
                  <Star
                    key={i}
                    size={24}
                    className={
                      done
                        ? 'learning-star completed'
                        : 'learning-star'
                    }
                    aria-hidden="true"
                  />
                ))}
              </div>

              <span
                className="learning-lesson-status"
                data-state={level.state}
              >
                {locked
                  ? 'Bloqueado'
                  : done
                    ? 'Completado'
                    : 'Disponible'}
              </span>

              <button
                type="button"
                className={`learning-lesson-play ${
                  done ? 'play-completed' : ''
                }`}
                disabled={busy || locked}
                onClick={() => onOpenMission(level)}
                aria-label={`${level.title} ${
                  locked
                    ? 'Bloqueado'
                    : done
                      ? 'Completado'
                      : 'Disponible'
                }`}
              >
                {locked ? (
                  <LockKeyhole size={19} />
                ) : (
                  <Gamepad2 size={20} />
                )}

                {locked
                  ? 'Bloqueado'
                  : done
                    ? 'Jugar'
                    : 'Empezar'}
              </button>

            </article>
          );
        })}

      </div>
    </section>
  );
}
