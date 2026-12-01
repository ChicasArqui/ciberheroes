import Brand from './Brand.jsx';

export default function Header({ onLogin, onHome, showLogin = true }) {
  return (
    <header className="site-header">
      <Brand onHome={onHome} />
      {showLogin && (
        <nav className="header-nav" aria-label="Navegación principal">
          <button className="nav-login" type="button" onClick={onLogin}>Iniciar sesión <span aria-hidden="true">↗</span></button>
        </nav>
      )}
    </header>
  );
}
