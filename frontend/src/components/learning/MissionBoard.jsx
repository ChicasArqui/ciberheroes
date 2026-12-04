
import {
  ArrowLeft,
  ArrowRight,
  Shield,
  ShieldCheck,
  ShieldOff,
  Lightbulb,
  MessageCircle,
  Trophy,
  Star,
  Gem,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Gamepad2
} from 'lucide-react';

import { getWorldAssets } from './worldAssets.js';

export default function MissionBoard({
  module,
  level,
  attempt,
  feedback,
  previousFeedback,
  error,
  retry,
  busy,
  onAnswer,
  onContinue,
  onRetry,
  onNext,
  onRestart,
  onMap,
  headingRef
}) {
  const question = attempt.currentQuestion;
  const assets = getWorldAssets(module?.id);
  const passed = attempt.status === 'PASSED';
  const exhausted = attempt.status === 'EXHAUSTED';
  const finished = passed || exhausted;

  return (
    <section
      className="learning-mission-page"
      aria-label="Misión"
      style={{
        '--world-color': assets.color,
        '--world-background': assets.background
      }}
    >

      {/* Encabezado de la aventura */}

      <header className="learning-mission-header">
        <button
          type="button"
          className="learning-back-button"
          onClick={onMap}
          disabled={busy}
        >
          <ArrowLeft size={20} />
          Volver al módulo
        </button>

        <div className="learning-mission-title">
          <span>{module?.title || 'Aventura digital'}</span>

          <h1 ref={headingRef} tabIndex={-1}>
            {level.title}
          </h1>
          {level.objective && <p>{level.objective}</p>}
        </div>

        <div className="learning-shield-counter">
          <div className="learning-shield-icons">
            {Array.from(
              { length: attempt.shieldsRemaining },
              (_, index) => (
                <ShieldCheck
                  key={index}
                  size={28}
                  aria-hidden="true"
                />
              )
            )}

            {attempt.shieldsRemaining === 0 && (
              <ShieldOff size={28} aria-hidden="true" />
            )}
          </div>

          <strong>
            Escudos: {attempt.shieldsRemaining}
          </strong>
        </div>
      </header>

      {/* Error de conexión */}

      {(error || retry) && (
        <div className="learning-mission-error">
          <AlertCircle size={24} />

          <p role="alert">
            {error || 'Quedó una respuesta pendiente. Reinténtala para continuar.'}
          </p>

          {retry && (
            <button
              type="button"
              className="learning-button-purple"
              disabled={busy}
              onClick={onRetry}
            >
              <RotateCcw size={18} />
              Reintentar respuesta
            </button>
          )}
        </div>
      )}

      {/* Pantalla de victoria o derrota */}

      {finished ? (
        <div
          className={`learning-result ${
            passed ? 'result-victory' : 'result-exhausted'
          }`}
        >
          <img
            src="/assets/pipo-bienvenida.png"
            alt="Pipo"
            className="learning-result-pipo"
          />

          <div className="learning-result-medal">
            {passed ? (
              <Trophy size={64} />
            ) : (
              <ShieldOff size={64} />
            )}
          </div>

          <h2>
            {passed
              ? '¡Misión completada!'
              : '¡Recarga tus escudos!'}
          </h2>

          <p>
            {passed
              ? '¡Lo lograste, CiberHéroe! Sigue protegiendo el mundo digital.'
              : 'Cada intento te ayuda a aprender. Pipo confía en ti.'}
          </p>

          {(feedback || previousFeedback) && (
            <p role="status">{feedback?.feedback ?? previousFeedback?.text}</p>
          )}

          {passed && feedback?.reward?.firstCompletion && (
            <div className="learning-result-rewards">
              <div className="learning-reward-xp">
                <Star size={30} />
                <strong>+{feedback.reward.xp} XP</strong>
              </div>

              <div className="learning-reward-gems">
                <Gem size={30} />
                <strong>+{feedback.reward.gems} gemas</strong>
              </div>

              <p>
                Ganaste {feedback.reward.xp} XP y{' '}
                {feedback.reward.gems} gemas.
              </p>
            </div>
          )}

          {passed && feedback?.reward?.firstCompletion === false && (
            <p>
              ¡Buen trabajo! Ya habías conseguido el premio
              de esta misión.
            </p>
          )}

          <div className="learning-result-actions">
            {passed && onNext && (
              <button
                type="button"
                className="learning-button-purple"
                onClick={onNext}
                disabled={busy}
              >
                Siguiente nivel
                <ArrowRight size={20} />
              </button>
            )}
            <button
              type="button"
              className="learning-button-purple"
              onClick={onMap}
              disabled={busy}
            >
              <ArrowLeft size={20} />
              Volver al módulo
            </button>

            <button
              type="button"
              className="learning-button-yellow"
              onClick={onRestart}
              disabled={busy}
            >
              <RotateCcw size={20} />

              {passed
                ? 'Jugar otra vez'
                : 'Volver a intentar'}
            </button>
          </div>
        </div>

      ) : (

        <div className="learning-game-grid">

          {/* Columna izquierda: escenario */}

          <div className="learning-game-scene">

            <div className="learning-game-window">
              <div className="learning-window-dots">
                <span />
                <span />
                <span />
              </div>

              <span>ESCENARIO INTERACTIVO</span>
              <Gamepad2 size={20} />
            </div>

            <div className="learning-game-landscape">

              <span className="learning-sparkle sparkle-one">
                ✦
              </span>

              <span className="learning-sparkle sparkle-two">
                ✧
              </span>

              <span className="learning-sparkle sparkle-three">
                ✦
              </span>

              {assets.image ? (
                <img
                  src={assets.image}
                  alt=""
                  className="learning-game-island"
                />
              ) : (
                <Shield size={85} aria-hidden="true" />
              )}

              <span className="learning-game-world-label">
                {module?.title || 'Ciberespacio'}
              </span>
            </div>

            {!feedback && question?.scene && (
              <div className="learning-game-message">

                <div className="learning-message-heading">
                  <MessageCircle size={22} />
                  <h2>{question.scene.title}</h2>
                </div>

                {question.scene.location && (
                  <span className="learning-scene-location">
                    {question.scene.location}
                  </span>
                )}

                {question.scene.sender && (
                  <p className="learning-message-sender">
                    De: {question.scene.sender}
                  </p>
                )}

                {question.scene.message && (
                  <blockquote>
                    {question.scene.message}
                  </blockquote>
                )}

                {question.scene.addressText && (
                  <p className="learning-simulated-address">
                    {question.scene.addressText}
                  </p>
                )}
              </div>
            )}

            <div className="learning-pipo-guide">
              <img
                src="/assets/pipo-saludo.png"
                alt=""
              />

              <div>
                <strong>Pipo, tu compañero</strong>

                <p>
                  ¡Observa con atención antes de tomar
                  una decisión!
                </p>
              </div>
            </div>

            {!feedback && question?.hints?.length > 0 && (
              <details
                className="learning-game-hint"
                key={question.id}
              >
                <summary>
                  <Lightbulb size={22} />
                  Pista de Pipo
                </summary>

                <ul>
                  {question.hints.map((hint, index) => (
                    <li key={index}>{hint}</li>
                  ))}
                </ul>
              </details>
            )}

          </div>

          {/* Columna derecha: decisiones */}

          <div className="learning-game-decisions">

            <span className="learning-decision-label">
              TU SIGUIENTE MOVIMIENTO
            </span>

            {feedback ? (

              <div
                className={`learning-answer-feedback ${
                  feedback.correct
                    ? 'answer-correct'
                    : 'answer-incorrect'
                }`}
                role="status"
              >
                {feedback.correct ? (
                  <CheckCircle2 size={58} />
                ) : (
                  <Shield size={58} />
                )}

                <h2>
                  {feedback.correct
                    ? '¡Excelente jugada!'
                    : '¡Sigue aprendiendo!'}
                </h2>

                <p>{feedback.feedback}</p>

                <button
                  type="button"
                  className="learning-button-purple"
                  onClick={onContinue}
                  disabled={busy}
                >
                  {feedback.correct
                    ? 'Continuar aventura'
                    : 'Intentar otra vez'}

                  <ArrowRight size={20} />
                </button>
              </div>

            ) : question && (

              <>
                {previousFeedback && (
                  <p className="learning-previous-feedback">
                    Última respuesta: {previousFeedback.text}
                  </p>
                )}

                <h2 className="learning-game-question">
                  {question.text}
                </h2>

                <div className="learning-game-options">
                  {question.options.map((option, index) => (
                    <button
                      key={option.id}
                      type="button"
                      className="learning-game-option"
                      disabled={busy || Boolean(retry)}
                      onClick={() => onAnswer(option.id)}
                      aria-label={option.text}
                    >
                      <span
                        className="learning-option-letter"
                        aria-hidden="true"
                      >
                        {String.fromCharCode(65 + index)}
                      </span>

                      <span>{option.text}</span>

                      <ArrowRight
                        size={20}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>

                {busy && (
                  <p role="status">
                    Guardando tu respuesta…
                  </p>
                )}

                <div className="learning-game-tip">
                  <ShieldCheck size={23} />

                  <p>
                    Piensa con calma. Cada decisión
                    cuenta en tu aventura digital.
                  </p>
                </div>
              </>
            )}

          </div>
        </div>
      )}
    </section>
  );
}
