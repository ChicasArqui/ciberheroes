import './ChildLearningHomeFinal.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import LearningStats from '../components/learning/LearningStats.jsx';
import {
  getApiErrorMessage,
  getLatestChildMissionAttempt,
  startChildMission,
  submitChildMissionAnswer
} from '../services/api.js';

import { findChildAvatar } from '../services/childAvatars.js';

import LearningSidebar from '../components/learning/LearningSidebar.jsx';
import LearningHeader from '../components/learning/LearningHeader.jsx';
import LearningHome from '../components/learning/LearningHome.jsx';
import LearningMap from '../components/learning/LearningMap.jsx';
import LearningModule from '../components/learning/LearningModule.jsx';
import LearningTrophies from '../components/learning/LearningTrophies.jsx';
import MissionBoard from '../components/learning/MissionBoard.jsx';

import './ChildLearningSpace.css';

export default function ChildLearningSpace({
  profile,
  modules,
  progress,
  loadStatus,
  loadError,
  isRetrying,
  message,
  onRetry,
  onRefresh,
  initialView = 'home',
  onViewChange,
  onAccessError,
  onChangeProfile,
  onOpenHero,
  onOpenShop,
  onExit
}) {
  // Navegación

  const [currentView, setCurrentView] = useState(initialView);
  const [selectedModuleId, setSelectedModuleId] = useState(null);

  // Motor de misiones

  const [mission, setMission] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [previousFeedback, setPreviousFeedback] = useState(null);
  const [retry, setRetry] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const inFlight = useRef(false);
  const missionHeadingRef = useRef(null);
  const contentRef = useRef(null);

  const levels = modules.flatMap(module => module.levels);

  const nextLevel = levels.find(
    level => level.state === 'AVAILABLE'
  );

  const activeLevel =
    mission?.attempt.status === 'ACTIVE'
      ? mission.level
      : null;

  const playableLevel = activeLevel ?? nextLevel;

  const selectedModule = modules.find(
    module => module.id === selectedModuleId
  );

  const missionModule = modules.find(module =>
    module.levels.some(
      level => level.id === mission?.level.id
    )
  );

  const avatar = findChildAvatar(profile.avatarId);

  const fullScreen =
    currentView === 'module' ||
    currentView === 'mission';
  const attemptId = mission?.attempt.id;
  const attemptStatus = mission?.attempt.status;
  const navigationBusy = busy || loadStatus === 'loading';
  const accountBusy = navigationBusy || isRetrying;
  const mapReady = loadStatus === 'success' && modules.length > 0;
  const missionIndex = levels.findIndex(level => level.id === mission?.level.id);
  const followingLevel = mapReady && attemptStatus === 'PASSED' && missionIndex >= 0
    ? levels[missionIndex + 1]
    : undefined;
  let catalogStatus = null;

  if (loadStatus === 'loading' || loadStatus === 'idle') {
    catalogStatus = <p className="learning-loading" role="status">Cargando tus aventuras...</p>;
  } else if (loadStatus === 'error') {
    catalogStatus = (
      <div className="child-mission-error">
        <p role="alert">{loadError || 'No pudimos cargar tus aventuras. Reintenta en un momento.'}</p>
        <button
          type="button"
          className="learning-button-purple"
          onClick={onRetry}
          disabled={isRetrying}
        >
          {isRetrying ? 'Reintentando…' : 'Reintentar'}
        </button>
      </div>
    );
  } else if (loadStatus === 'empty' || !modules.length) {
    catalogStatus = <p role="status">Todavía no hay aventuras disponibles. Vuelve pronto.</p>;
  }

  const viewTitles = new Map([
    ['home', 'Espacio del Héroe'],
    ['map', 'Mapa de aventuras'],
    ['module', selectedModule?.title || 'Lecciones'],
    ['mission', mission?.level.title || 'Aventura']
  ]);

  // Accesibilidad y navegación

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    content.scrollTop = 0;
    const focusTarget = currentView === 'mission' ? missionHeadingRef.current : content;
    focusTarget?.focus({ preventScroll: true });
  }, [currentView, attemptId, attemptStatus]);

  function navigate(view) {
    if (inFlight.current) return;

    setError('');
    setCurrentView(view);
  }

  useEffect(() => {
    onViewChange?.(currentView);
  }, [currentView, onViewChange]);

  function openModule(moduleId) {
    if (inFlight.current) return;

    const module = modules.find(
      item => item.id === moduleId
    );

    if (!module) return;

    setSelectedModuleId(moduleId);
    navigate('module');
  }

  function returnToModule() {
    const moduleId =
      missionModule?.id || selectedModuleId;

    if (moduleId) {
      openModule(moduleId);
    } else {
      navigate('map');
    }
  }

  // Gestión de errores y sesión

  function handleMissionError(cause, fallback) {
    if (cause.status === 401 || cause.status === 403) {
      setCurrentView('home');
      setMission(null);
      setRetry(null);
      setFeedback(null);
      setPreviousFeedback(null);

      onRefresh();
      return;
    }

    setError(getApiErrorMessage(cause, fallback));
  }

  // Iniciar o recuperar una misión

  async function openMission(
    level,
    { restart = false } = {}
  ) {
    if (
      inFlight.current ||
      !level ||
      level.state === 'LOCKED'
    ) {
      return;
    }

    const module = modules.find(item =>
      item.levels.some(entry => entry.id === level.id)
    );

    if (module) {
      setSelectedModuleId(module.id);
    }

    inFlight.current = true;
    setBusy(true);
    setError('');

    try {
      const saved = restart ? null : await getLatestChildMissionAttempt(level.id);
      const { attempt } = saved?.attempt ? saved : await startChildMission(level.id);
      const sameRevision = mission?.attempt.id === attempt.id &&
        mission.attempt.revision === attempt.revision;

      setMission({ level, attempt });
      setFeedback(null);
      setPreviousFeedback(attempt.lastFeedback);
      setRetry(sameRevision ? retry : null);
      if (retry && mission?.attempt.id === attempt.id && !sameRevision) {
        onRefresh({ background: true });
      }
      setCurrentView('mission');

    } catch (cause) {
      if (cause.code === 'LEVEL_LOCKED') {
        onRefresh();
      }

      handleMissionError(
        cause,
        cause.code === 'LEVEL_LOCKED'
          ? 'Este nivel sigue bloqueado. Completa primero el nivel anterior.'
          : 'No pudimos abrir la misión. Inténtalo de nuevo.'
      );

    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  // Enviar respuestas al backend

  async function sendAnswer(payload) {
    if (
      inFlight.current ||
      !mission ||
      !payload
    ) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setError('');

    try {
      const result = await submitChildMissionAnswer(
        mission.attempt.id,
        payload
      );

      setMission({
        level: mission.level,
        attempt: result.attempt
      });

      setRetry(null);
      setPreviousFeedback(null);
      setFeedback({ ...result, shouldRefreshAttempt: Boolean(retry) });

      // El mapa y los puntos se actualizan desde la misma lectura del servidor.
      onRefresh({ background: result.attempt.status !== 'PASSED' });

    } catch (cause) {
      if (cause.status === 409 && cause.code === 'QUESTION_NOT_CURRENT' &&
          cause.attempt?.id === mission.attempt.id) {
        setMission({ level: mission.level, attempt: cause.attempt });
        setRetry(null);
        setFeedback(null);
        setPreviousFeedback(cause.attempt.lastFeedback);
        setError('La misión se sincronizó con tu progreso actual.');
        onRefresh({ background: cause.attempt.status !== 'PASSED' });
        return;
      }

      const canRetry =
        !cause.status ||
        cause.status >= 500 ||
        cause.status === 429;

      setRetry(canRetry ? payload : null);

      if (cause.status === 409) {
        setCurrentView('map');
        setMission(null);
        setFeedback(null);
        onRefresh();
      }

      handleMissionError(
        cause,
        cause.status === 409
          ? 'La misión cambió. Ábrela de nuevo desde el mapa.'
          : 'No pudimos confirmar tu respuesta. Inténtalo de nuevo.'
      );

    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function continueMission() {
    if (inFlight.current || !mission || !feedback) return;

    if (!feedback.shouldRefreshAttempt) {
      setFeedback(null);
      return;
    }

    const { level, attempt: confirmedAttempt } = mission;
    inFlight.current = true;
    setBusy(true);
    setError('');

    try {
      // El recibo conserva la respuesta confirmada, aunque otra pestaña haya avanzado.
      const { attempt } = await getLatestChildMissionAttempt(level.id);
      if (!attempt) {
        setError('No pudimos recuperar esta misión. Inténtalo de nuevo.');
        return;
      }

      const progressed = attempt.id !== confirmedAttempt.id ||
        attempt.revision !== confirmedAttempt.revision;
      setMission({ level, attempt });
      setPreviousFeedback(progressed ? attempt.lastFeedback : null);
      setFeedback(null);
      if (progressed) onRefresh({ background: true });
    } catch (cause) {
      handleMissionError(cause, 'No pudimos sincronizar la misión. Inténtalo de nuevo.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  // Seleccionar una alternativa

  function selectAnswer(optionId) {
    if (
      !mission?.attempt.currentQuestion ||
      retry ||
      feedback
    ) {
      return;
    }

    void sendAnswer({
      optionId,
      questionId: mission.attempt.currentQuestion.id,
      expectedRevision: mission.attempt.revision,
      requestId: globalThis.crypto.randomUUID()
    });
  }

  // Interfaz principal

  return (
    <section
      className={`child-learning-space ${
        fullScreen ? 'learning-fullscreen' : ''
      }`}
    >
      {!fullScreen && (
      <LearningSidebar
        profile={profile}
        avatar={avatar}
        modules={modules}
        currentView={currentView}
        busy={navigationBusy}
        isRetrying={isRetrying}
        onNavigate={navigate}
        onOpenHero={onOpenHero}
        onOpenShop={onOpenShop}
        onChangeProfile={onChangeProfile}
        onExit={onExit}
      />
      )}

      <div className="child-learning-content">

        <LearningHeader
          profile={profile}
          avatar={avatar}
          progress={progress}
          title={viewTitles.get(currentView)}
          view={currentView}
          fullScreen={fullScreen}
          navigationBusy={navigationBusy}
          accountBusy={accountBusy}
          onNavigate={navigate}
          onOpenHero={onOpenHero}
          onOpenShop={onOpenShop}
          onChangeProfile={onChangeProfile}
          onExit={onExit}
        />

        <div
          className="learning-view-content"
          ref={contentRef}
          tabIndex={-1}
        >
          {currentView !== 'mission' && error && (
            <p
              className="guardian-error"
              role="alert"
            >
              {error}
            </p>
          )}

          {currentView !== 'mission' && currentView !== 'map' && currentView !== 'trophies' && catalogStatus}
          {currentView === 'home' && loadStatus === 'success' && (
          <LearningStats
             modules={modules}
             progress={progress}
             onOpenTrophies={() => navigate('trophies')}
           />
          )}
          {currentView === 'home' && (
            <LearningHome
              profile={profile}
              modules={modules}
              playableLevel={playableLevel}
              activeLevel={activeLevel}
              busy={busy || loadStatus !== 'success'}
              mapBusy={busy}
              onOpenModule={openModule}
              onOpenMission={openMission}
              onOpenMap={() => navigate('map')}
            />
          )}

          {currentView === 'map' && (
            <LearningMap
              modules={mapReady ? modules : []}
              catalogStatus={catalogStatus}
              busy={busy}
              onOpenModule={openModule}
              onBack={() => navigate('home')}
            />
          )}

          {currentView === 'trophies' && (
            <LearningTrophies key={profile.id} onAccessError={onAccessError} />
          )}

          {currentView === 'module' &&
            selectedModule && (
              <LearningModule
                module={selectedModule}
                busy={busy || loadStatus !== 'success'}
                onBack={() => navigate('map')}
                onOpenMission={openMission}
              />
            )}

          {currentView === 'module' &&
            !selectedModule && (
              <button
                type="button"
                className="learning-back-button"
                onClick={() => navigate('map')}
              >
                Volver al mapa
              </button>
            )}

          {currentView === 'mission' && mission && (
            <MissionBoard
              module={missionModule}
              level={mission.level}
              attempt={mission.attempt}
              feedback={feedback}
              previousFeedback={previousFeedback}
              error={error}
              retry={retry}
              busy={busy}
              onAnswer={selectAnswer}
              headingRef={missionHeadingRef}
              onContinue={continueMission}
              onRetry={() => void sendAnswer(retry)}
              onNext={followingLevel?.state === 'AVAILABLE' || followingLevel?.state === 'COMPLETED' ? () => void openMission(followingLevel, { restart: followingLevel.state === 'COMPLETED' }) : undefined}
              onRestart={() =>
                void openMission(mission.level, {
                  restart: true
                })
              }
              onMap={returnToModule}
            />
          )}

          {message && (
            <p
              className="guardian-error"
              role="alert"
            >
              {message}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
