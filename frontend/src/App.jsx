import { useEffect, useState } from 'react';
import { Info, X } from 'lucide-react';
import Header from './components/Header.jsx';
import PipoScene from './components/PipoScene.jsx';
import WelcomePage from './pages/WelcomePage.jsx';
import RoleSelectionPage from './pages/RoleSelectionPage.jsx';
import GuardianRegisterPage from './pages/GuardianRegisterPage.jsx';
import GuardianLoginPage from './pages/GuardianLoginPage.jsx';
import GuardianPasswordResetPage from './pages/GuardianPasswordResetPage.jsx';
import GuardianSpacePage from './pages/GuardianSpacePage.jsx';

function getScreenFromHash() {
  const screenHash = window.location.hash.slice(1).split('?')[0];
  if (screenHash === 'roles') return 'roles';
  if (screenHash === 'guardian-register') return 'guardian-register';
  if (screenHash === 'guardian-login') return 'guardian-login';
  if (screenHash === 'guardian-reset-password') return 'guardian-reset-password';
  if (screenHash === 'guardian-space') return 'guardian-space';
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

  useEffect(() => {
    const handlePopState = () => {
      setNotice('');
      setScreen(getScreenFromHash);
      setPipoSceneOverride('');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const openRoleSelection = () => {
    setNotice('');
    setPipoSceneOverride('');
    setScreen('roles');
    window.history.pushState({ screen: 'roles' }, '', '#roles');
  };

  const goWelcome = () => {
    setNotice('');
    setPipoSceneOverride('');
    setScreen('welcome');
    window.history.pushState({ screen: 'welcome' }, '', '#inicio');
  };

  const openGuardianRegister = () => {
    setNotice('');
    setPipoSceneOverride('');
    setScreen('guardian-register');
    window.history.pushState(
      { screen: 'guardian-register' },
      '',
      '#guardian-register'
    );
  };

  const openGuardianLogin = () => {
    setNotice('');
    setPipoSceneOverride('');
    setScreen('guardian-login');
    window.history.pushState(
      { screen: 'guardian-login' },
      '',
      '#guardian-login'
    );
  };

  const openGuardianSpace = () => {
    setNotice('');
    setPipoSceneOverride('');
    setScreen('guardian-space');
    window.history.pushState(
      { screen: 'guardian-space' },
      '',
      '#guardian-space'
    );
  };

  const showScopeNotice = (role) => {
    if (role === 'guardian') {
      openGuardianRegister();
      return;
    }

    setNotice('El acceso de CiberHéroe se integrará en una tarea posterior.');
  };

  if (screen === 'guardian-space') {
    return <GuardianSpacePage onLogin={openGuardianLogin} onHome={goWelcome} />;
  }

  return (
    <div className="app-shell">
      <Header onLogin={openGuardianLogin} />
      <main className="main-content">
        <div className={`stage ${screen === 'welcome' ? 'welcome-stage' : 'roles-stage'}`}>
          <section className="content" aria-live="polite">
            {screen === 'welcome' ? (
              <WelcomePage onStart={openRoleSelection} onLogin={openGuardianLogin} />
            ) : screen === 'roles' ? (
              <RoleSelectionPage onBack={goWelcome} onRole={showScopeNotice} />
            ) : screen === 'guardian-register' ? (
              <GuardianRegisterPage
                onLogin={openGuardianLogin}
                onGuardianSpace={openGuardianSpace}
                onRegistrationComplete={() => setPipoSceneOverride('guardian-success')}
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
