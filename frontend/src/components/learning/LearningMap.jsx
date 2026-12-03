
import {
  Crown,
  LockKeyhole,
  Map,
  ArrowLeft,
  Compass
} from 'lucide-react';

import { getWorldAssets } from './worldAssets.js';

export default function LearningMap({
  modules,
  busy,
  onOpenModule,
  onBack
}) {
  const positions = [
    { x: 23, y: 25 },
    { x: 73, y: 25 },
    { x: 25, y: 73 },
    { x: 75, y: 73 }
  ];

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

        <div className="learning-map-progress">
          <Crown size={28} />
          <div>
            <strong>{completedCount}/{totalLevels}</strong>
            <span>Lecciones completadas</span>
          </div>
        </div>
      </div>

      <div className="learning-island-map">

        <svg
          className="learning-map-paths"
          viewBox="0 0 1000 600"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {modules.slice(0, 4).map((module, index) => {
            if (index === 0) return null;

            const previous = positions.at(index - 1);
            const current = positions.at(index);

            return (
              <path
                key={module.id}
                d={`M ${previous.x * 10} ${previous.y * 6}
                    Q 500 ${(previous.y + current.y) * 3 - 65}
                    ${current.x * 10} ${current.y * 6}`}
                fill="none"
                stroke="#A991DB"
                strokeWidth="5"
                strokeDasharray="4 13"
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        <div className="learning-map-compass">
          <Compass size={42} aria-hidden="true" />
        </div>

        {modules.map((module, index) => {
          const assets = getWorldAssets(module.id);

          const position = positions.at(index);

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
              className={`learning-island ${
                locked ? 'is-locked' : ''
              } ${!position ? 'learning-island-extra' : ''}`}
              disabled={busy || locked}
              style={{
                ...(position ? {
                  '--island-x': `${position.x}%`,
                  '--island-y': `${position.y}%`
                } : {}),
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
    </section>
  );
}
