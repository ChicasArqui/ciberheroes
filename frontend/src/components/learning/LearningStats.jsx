import { Star, Gem, Trophy, ShieldCheck } from 'lucide-react';

export default function LearningStats({ modules, progress, onOpenTrophies }) {
  const levels = modules.flatMap(module => module.levels ?? []);

  const completed = levels.filter(
    level => level.state === 'COMPLETED'
  ).length;

  return (
    <section
      className="learning-dashboard-stats"
      aria-label="Progreso del CiberHéroe"
    >
      <article className="hero-stat-card stat-xp">
        <div className="hero-stat-icon">
          <Star aria-hidden="true" />
        </div>

        <div>
          <span>Puntos de Experiencia</span>
          <strong>
            {progress?.xp == null
              ? '— XP'
              : `${progress.xp} XP`}
          </strong>
        </div>
      </article>

      <article className="hero-stat-card stat-gems">
        <div className="hero-stat-icon">
          <Gem aria-hidden="true" />
        </div>

        <div>
          <span>Gemas Mágicas</span>
          <strong>
            {progress?.gems == null
              ? '— Gemas'
              : `${progress.gems} Gemas`}
          </strong>
        </div>
      </article>

      <button type="button" className="hero-stat-card stat-trophies" onClick={onOpenTrophies}>
        <div className="hero-stat-icon">
          <Trophy aria-hidden="true" />
        </div>

        <div>
          <strong>Ver trofeos</strong>
        </div>
      </button>

      <article className="hero-stat-card stat-missions">
        <div className="hero-stat-icon">
          <ShieldCheck aria-hidden="true" />
        </div>

        <div>
          <span>Misiones Listas</span>
          <strong>
            {completed} / {levels.length}
          </strong>
        </div>
      </article>
    </section>
  );
}
