import {
  Crown,
  Compass,
  Gamepad2,
  ArrowRight,
  LockKeyhole,
  Check
} from 'lucide-react';

import { getWorldAssets } from './worldAssets.js';

export default function LearningHome({
  profile,
  modules,
  playableLevel,
  activeLevel,
  busy,
  mapBusy,
  onOpenModule,
  onOpenMission,
  onOpenMap
}) {
  return (
    <div className="learning-home">

      <section className="learning-hero-banner">

        <div className="learning-hero-copy">
          <span className="learning-hero-label">
            ● ¡AVENTURA LISTA PARA DEFENDER!
          </span>

          <h1>
            ¡Hola, <em>{profile.nickname}</em>!
            <br />
            Protege el CiberEspacio 🛡️
          </h1>

          <p>
            Explora nuevos mundos, supera desafíos y
            conviértete en un verdadero CiberHéroe.
          </p>

          <div className="learning-hero-actions">
            {playableLevel && (
              <button
                type="button"
                className="learning-button-yellow"
                disabled={busy}
                onClick={() => onOpenMission(playableLevel)}
              >
                <Gamepad2 />
                {activeLevel
                  ? 'Continuar aventura'
                  : 'Empezar aventura'}
              </button>
            )}

            <button
              type="button"
              className="learning-button-glass"
              onClick={onOpenMap}
              disabled={mapBusy}
            >
              <Compass />
              Explorar Mapa
            </button>
          </div>
        </div>

        <div className="learning-pipo-container">
          <img
            className="learning-hero-pipo"
            src="/assets/pipo-bienvenida.png"
            alt="Pipo, tu compañero de aventuras"
          />

          <span className="learning-pipo-name">
            ✦ Pipo el Guía Digital
          </span>
        </div>

      </section>

      <section className="learning-world-section">

        <div className="learning-section-heading">
          <div>
            <h2>
              Los {modules.length} Mundos del CiberEspacio 🏝️
            </h2>

            <p>
              Supera los retos de cada reino para
              blindar tu identidad digital.
            </p>
          </div>

          <button
            type="button"
            className="learning-text-button"
            onClick={onOpenMap}
            disabled={mapBusy}
          >
            Ver mapa completo
            <ArrowRight />
          </button>
        </div>

        <div className="learning-world-grid">

          {modules.map((module, index) => {
            const assets = getWorldAssets(module.id);

            const completed = module.levels.filter(
              level => level.state === 'COMPLETED'
            ).length;

            const total = module.levels.length;

            const locked =
              total === 0 ||
              module.levels.every(
                level => level.state === 'LOCKED'
              );

            const finished =
              total > 0 && completed === total;

            const available =
              module.levels.some(
                level => level.state === 'AVAILABLE'
              );

            return (
              <button
                type="button"
                key={module.id}
                className={`learning-world-card ${
                  available && !finished
                    ? 'world-active'
                    : ''
                }`}
                style={{
                  '--world-color': assets.color,
                  '--world-background': assets.background
                }}
                disabled={busy || locked}
                onClick={() => onOpenModule(module.id)}
              >

                <div className="learning-world-art">

                  <span
                    className={`learning-world-status ${
                      finished
                        ? 'status-complete'
                        : available
                          ? 'status-active'
                          : 'status-locked'
                    }`}
                  >
                    {finished ? (
                      <>
                        Superado <Check />
                      </>
                    ) : available ? (
                      <>¡En aventura! 🔥</>
                    ) : (
                      <>
                        <LockKeyhole />
                        Bloqueado
                      </>
                    )}
                  </span>

                  {assets.image && (
                    <img src={assets.image} alt="" />
                  )}
                </div>

                <div className="learning-world-info">

                  <span className="learning-world-eyebrow">
                    MUNDO {index + 1} • {total}{' '}
                    {total === 1
                      ? 'lección'
                      : 'lecciones'}
                  </span>

                  <h3>{module.title}</h3>

                  <p>{assets.description}</p>

                  <div className="learning-world-footer">
                    <div
                      className="learning-crowns"
                      aria-label={`${completed} de ${total} niveles completados`}
                    >
                      {module.levels.map(level => (
                        <Crown
                          key={level.id}
                          className={
                            level.state === 'COMPLETED'
                              ? 'learning-crown completed'
                              : 'learning-crown'
                          }
                          aria-hidden="true"
                        />
                      ))}
                    </div>

                    <strong>
                      {completed} de {total}{' '}
                      {total === 1
                        ? 'lección completada'
                        : 'lecciones completadas'}
                    </strong>
                  </div>

                </div>
              </button>
            );
          })}

        </div>

      </section>
    </div>
  );
}
