
import {
  Crown,
  LockKeyhole,
  Map,
  ArrowLeft,
  Compass
} from 'lucide-react';

import { getWorldAssets } from './worldAssets.js';

const islandPaths = [
  'M 250 150 Q 500 85 750 150',
  'M 750 150 C 580 150 420 450 250 450',
  'M 250 450 Q 500 385 750 450'
];

export default function LearningMap({
  modules,
  catalogStatus,
  busy,
  onOpenModule,
  onBack
}) {
  const completedCount = modules.reduce(
    (total, module) =>
      total + module.levels.filter(
        level => level.state === 'COMPLETED'
      ).length,
    0
  );

  const totalLevels = modules.reduce(
    (total, module) => total + module.levels.length,
    0
  );

  return (
    <section className="learning-map-page">

      <div className="learning-map-heading">
        <div>
          <button
            type="button"
            className="learning-back-button"
            onClick={onBack}
            disabled={busy}
          >
            <ArrowLeft size={18} />
            Volver al inicio
          </button>

          <h1>
            <Map size={30} />
            Mapa de aventuras
          </h1>

          <p>
            Explora el archipiélago digital y
            conquista nuevos mundos junto a Pipo.
          </p>
        </div>

        {modules.length > 0 && (
          <div className="learning-map-progress">
            <Crown size={28} aria-hidden="true" />
            <div>
              <strong>{completedCount}/{totalLevels}</strong>
              <span>Lecciones completadas</span>
            </div>
          </div>
        )}
      </div>

      {modules.length === 0 ? (
        <div className="learning-map-status">{catalogStatus}</div>
      ) : (
        <div className="learning-island-map">

          <svg
            className="learning-map-paths"
            viewBox="0 0 1000 600"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {islandPaths.slice(0, modules.length - 1).map(path => (
              <path
                key={path}
                d={path}
                fill="none"
                stroke="#A991DB"
                strokeWidth="5"
                strokeDasharray="4 13"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>

          <div className="learning-map-compass">
            <Compass size={42} aria-hidden="true" />
          </div>

          {modules.map((module, index) => {
            const assets = getWorldAssets(module.id);

            const completed = module.levels.filter(
              level => level.state === 'COMPLETED'
            ).length;

            const locked = module.levels.length === 0 ||
              module.levels.every(
                level => level.state === 'LOCKED'
              );

            return (
              <button
                key={module.id}
                type="button"
                className={`learning-island${locked ? ' is-locked' : ''}`}
                disabled={busy || locked}
                style={{
                  '--world-color': assets.color,
                  '--world-background': assets.background
                }}
                onClick={() => onOpenModule(module.id)}
              >
                <div className="learning-island-art">

                  {assets.image ? (
                    <img
                      src={assets.image}
                      alt=""
                    />
                  ) : (
                    <Map size={70} aria-hidden="true" />
                  )}

                  {locked && (
                    <span className="learning-island-lock">
                      <LockKeyhole size={25} />
                    </span>
                  )}
                </div>

                <div className="learning-island-label">
                  <span>Mundo {index + 1}</span>
                  <strong>{module.title}</strong>

                  <div
                    className="learning-crowns"
                    aria-label={`${completed} de ${module.levels.length} niveles completados`}
                  >
                    {module.levels.map(level => (
                      <Crown
                        key={level.id}
                        size={21}
                        className={
                          level.state === 'COMPLETED'
                            ? 'learning-crown completed'
                            : 'learning-crown'
                        }
                        aria-hidden="true"
                      />
                    ))}
                  </div>

                  <small>
                    {locked
                      ? 'Bloqueado'
                      : `${completed}/${module.levels.length} completadas`}
                  </small>
                </div>
              </button>
            );
          })}

        </div>
      )}
    </section>
  );
}
