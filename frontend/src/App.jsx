import { useEffect, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';
import { logoutChild, logoutGuardian } from './services/api.js';
import Header from './components/Header.jsx';
import PipoScene from './components/PipoScene.jsx';
import WelcomePage from './pages/WelcomePage.jsx';
import RoleSelectionPage from './pages/RoleSelectionPage.jsx';
import GuardianRegisterPage from './pages/GuardianRegisterPage.jsx';
import GuardianLoginPage from './pages/GuardianLoginPage.jsx';
import GuardianPasswordResetPage from './pages/GuardianPasswordResetPage.jsx';
import GuardianSpacePage from './pages/GuardianSpacePage.jsx';
import ChildAccessPage from './pages/ChildAccessPage.jsx';

function getScreenFromHash() {
  const screenHash = window.location.hash.slice(1).split('?')[0];
  if (screenHash === 'roles') return 'roles';
  if (screenHash === 'guardian-register') return 'guardian-register';
  if (screenHash === 'guardian-login') return 'guardian-login';
  if (screenHash === 'guardian-reset-password') return 'guardian-reset-password';
  if (screenHash === 'guardian-space') return 'guardian-space';
  if (screenHash === 'child-access') return 'child-access';
  return 'welcome';
}

function getPasswordResetTokenFromHash() {
  const query = window.location.hash.split('?')[1] || '';
  return new URLSearchParams(query).get('token') || '';
}
export default function App() {
  const [screen, setScreen] = useState(getScreenFromHash);
  const [pipoSceneOverride, setPipoSceneOverride] = useState('');
  const [notice, setNotice] = useState('');
  const [startNewGuardianRegistration, setStartNewGuardianRegistration] = useState(false);
  const [isClosingGuardianSession, setIsClosingGuardianSession] = useState(false);
  const [guardianSessionCloseError, setGuardianSessionCloseError] = useState('');
  const [isClosingChildSession, setIsClosingChildSession] = useState(false);
  const [childSessionCloseError, setChildSessionCloseError] = useState('');
  const screenRef = useRef(screen);
  const pendingHistoryScreenRef = useRef(screen);
  const logoutPendingRef = useRef(false);
  const logoutErrorRef = useRef('');
  const childLogoutPendingRef = useRef(false);
  const childLogoutTargetRef = useRef('roles');
  const closeChildAccessRef = useRef(null);

  const updateScreen = (nextScreen) => {
    screenRef.current = nextScreen;
    setScreen(nextScreen);
  };

  const retryGuardianSessionClose = async () => {
    setIsClosingGuardianSession(true);
    try {
      await logoutGuardian();
      logoutErrorRef.current = '';
      setGuardianSessionCloseError('');
      setNotice('');
    } catch (error) {
      if (error.status === 401) {
        logoutErrorRef.current = '';
        setGuardianSessionCloseError('');
        setNotice('');
      } else {
        const message = 'No se pudo cerrar la sesión. Reinténtalo antes de dejar este dispositivo.';
        logoutErrorRef.current = message;
        setGuardianSessionCloseError(message);
        setNotice(message);
      }
    } finally {
      setIsClosingGuardianSession(false);
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      const nextScreen = getScreenFromHash();
      if (logoutPendingRef.current) {
        pendingHistoryScreenRef.current = nextScreen;
        return;
      }
      if (childLogoutPendingRef.current) {
        childLogoutTargetRef.current = nextScreen;
        return;
      }

      if (logoutErrorRef.current && nextScreen === 'guardian-space') {
        setNotice(logoutErrorRef.current);
        updateScreen('guardian-login');
        return;
      }

      const previousScreen = screenRef.current;
      setNotice('');
      setPipoSceneOverride('');
      if (previousScreen === 'child-access' && nextScreen !== 'child-access') {
        closeChildAccessRef.current?.(nextScreen, false);
        return;
      }
      if (previousScreen === 'guardian-space' && nextScreen !== 'guardian-space') {
        pendingHistoryScreenRef.current = nextScreen;
        logoutPendingRef.current = true;
        setIsClosingGuardianSession(true);
        setGuardianSessionCloseError('');
        logoutErrorRef.current = '';

        Promise.resolve()
          .then(() => logoutGuardian())
          .then(() => {
            logoutPendingRef.current = false;
            setIsClosingGuardianSession(false);
            setStartNewGuardianRegistration(false);
            updateScreen(pendingHistoryScreenRef.current);
          })
          .catch((error) => {
            logoutPendingRef.current = false;
            setIsClosingGuardianSession(false);
            const message = error.status === 401
              ? ''
              : 'No se pudo cerrar la sesión. Reinténtalo antes de dejar este dispositivo.';
            logoutErrorRef.current = message;
            setGuardianSessionCloseError(message);
            setNotice(message);
            setStartNewGuardianRegistration(
              pendingHistoryScreenRef.current === 'guardian-register'
            );
            updateScreen(
              pendingHistoryScreenRef.current === 'guardian-space'
                ? 'guardian-login'
                : pendingHistoryScreenRef.current
            );
          });
        return;
      }

      setStartNewGuardianRegistration(false);
      updateScreen(nextScreen);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const openRoleSelection = () => {
    setNotice('');
    setPipoSceneOverride('');
    setStartNewGuardianRegistration(false);
    updateScreen('roles');
    window.history.pushState({ screen: 'roles' }, '', '#roles');
  };

  const goWelcome = () => {
    setNotice('');
    setPipoSceneOverride('');
    setStartNewGuardianRegistration(false);
    updateScreen('welcome');
    window.history.pushState({ screen: 'welcome' }, '', '#inicio');
  };

  const openGuardianRegister = () => {
    setNotice('');
    setPipoSceneOverride('');
    setStartNewGuardianRegistration(true);
    updateScreen('guardian-register');
    window.history.pushState(
      { screen: 'guardian-register' },
      '',
      '#guardian-register'
    );
  };

  const openGuardianLogin = () => {
    setNotice('');
    setPipoSceneOverride('');
    setStartNewGuardianRegistration(false);
    updateScreen('guardian-login');
    window.history.pushState(
      { screen: 'guardian-login' },
      '',
      '#guardian-login'
    );
  };

  const openGuardianSpace = () => {
    setNotice('');
    setPipoSceneOverride('');
    setStartNewGuardianRegistration(false);
    logoutErrorRef.current = '';
    setGuardianSessionCloseError('');
    updateScreen('guardian-space');
    window.history.pushState(
      { screen: 'guardian-space' },
      '',
      '#guardian-space'
    );
  };

  const openChildAccess = () => {
    setNotice('');
    setPipoSceneOverride('');
    setChildSessionCloseError('');
    updateScreen('child-access');
    window.history.pushState({ screen: 'child-access' }, '', '#child-access');
  };

  const closeChildAccess = async (destination, pushHistory) => {
    childLogoutTargetRef.current = destination;
    if (childLogoutPendingRef.current) return;

    childLogoutPendingRef.current = true;
    setIsClosingChildSession(true);
    setChildSessionCloseError('');

    const completeExit = () => {
      childLogoutPendingRef.current = false;
      setIsClosingChildSession(false);
      setChildSessionCloseError('');
      updateScreen(childLogoutTargetRef.current);
      if (pushHistory) {
        const hash = childLogoutTargetRef.current === 'welcome'
          ? '#inicio'
          : `#${childLogoutTargetRef.current}`;
        window.history.pushState(
          { screen: childLogoutTargetRef.current },
          '',
          hash
        );
      }
    };

    try {
      await logoutChild();
      completeExit();
    } catch (error) {
      if (error.status === 401) {
        completeExit();
      } else {
        childLogoutPendingRef.current = false;
        setIsClosingChildSession(false);
        setChildSessionCloseError(
          'No se pudo cerrar la sesión. Reinténtalo antes de dejar este dispositivo.'
        );
        updateScreen('child-access');
        window.history.replaceState(
          { screen: 'child-access' },
          '',
          '#child-access'
        );
      }
    }
  };
  closeChildAccessRef.current = closeChildAccess;

  const leaveChildAccess = () => closeChildAccess('roles', true);
  const retryChildSessionClose = () => (
    closeChildAccess(childLogoutTargetRef.current, false)
  );

  const showScopeNotice = (role) => {
    if (role === 'guardian') {
      openGuardianRegister();
      return;
    }

    openChildAccess();
  };

  if (isClosingGuardianSession) {
    return (
      <main className="guardian-space-placeholder guardian-space-status">
        <p role="status">Cerrando tu sesión del Guardián…</p>
      </main>
    );
  }

  if (isClosingChildSession) {
    return (
      <main className="guardian-space-placeholder guardian-space-status">
        <p role="status">Cerrando tu sesión del CiberHéroe…</p>
      </main>
    );
  }

  if (screen === 'child-access' && childSessionCloseError) {
    return (
      <main className="guardian-space-placeholder guardian-space-status">
        <p role="alert">{childSessionCloseError}</p>
        <button
          className="cib20-primary-button"
          type="button"
          onClick={retryChildSessionClose}
        >
          Reintentar cierre de sesión
        </button>
      </main>
    );
  }

  if (screen === 'guardian-space') {
    if (guardianSessionCloseError) {
      return (
        <main className="guardian-space-placeholder guardian-space-status">
          <p role="alert">{guardianSessionCloseError}</p>
          <button
            className="cib20-primary-button"
            type="button"
            onClick={retryGuardianSessionClose}
          >
            Reintentar cierre de sesión
          </button>
        </main>
      );
    }

    return <GuardianSpacePage onLogin={openGuardianLogin} onHome={goWelcome} />;
  }

  return (
    <div className="app-shell">
      <Header
        onLogin={openGuardianLogin}
        onHome={screen === 'child-access'
          ? () => closeChildAccess('welcome', true)
          : goWelcome}
        showLogin={!['guardian-login', 'child-access'].includes(screen)}
      />
      <main className="main-content">
        <div className={`stage ${screen === 'welcome' ? 'welcome-stage' : 'roles-stage'}`}>
          <section className="content" aria-live="polite">
            {screen === 'welcome' ? (
              <WelcomePage onStart={openRoleSelection} onLogin={openGuardianLogin} />
            ) : screen === 'roles' ? (
              <RoleSelectionPage onBack={goWelcome} onRole={showScopeNotice} />
            ) : screen === 'child-access' ? (
              <ChildAccessPage onExit={leaveChildAccess} />
            ) : screen === 'guardian-register' ? (
              <GuardianRegisterPage
                onLogin={openGuardianLogin}
                onGuardianSpace={openGuardianSpace}
                onRegistrationComplete={() => setPipoSceneOverride('guardian-success')}
                startNewRegistration={startNewGuardianRegistration}
              />
            ) : screen === 'guardian-reset-password' ? (
              <GuardianPasswordResetPage
                token={getPasswordResetTokenFromHash()}
                onLogin={openGuardianLogin}
              />
            ) : (
              <GuardianLoginPage
                onRegister={openGuardianRegister}
                onAuthenticated={openGuardianSpace}
              />
            )}
            {notice && (
              <div className="scope-notice" role="status">
                <Info size={19} aria-hidden="true" />
                <p>{notice}</p>
                {guardianSessionCloseError && (
                  <button type="button" onClick={retryGuardianSessionClose}>
                    Reintentar cierre de sesión
                  </button>
                )}
                <button type="button" onClick={() => setNotice('')} aria-label="Cerrar aviso"><X size={17} /></button>
              </div>
            )}
          </section>
          <PipoScene scene={pipoSceneOverride || screen} />
        </div>
      </main>
    </div>
  );
}
