import Brand from './Brand.jsx';

export default function Header({ onLogin }) {
  return (
    <header className="site-header">
      <Brand />
      <nav className="header-nav" aria-label="Navegación principal">
        <button className="nav-login" type="button" onClick={onLogin}>Iniciar sesión <span aria-hidden="true">↗</span></button>
      </nav>
    </header>
  );
}
