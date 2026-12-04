import { useRef, useState } from 'react';
import { Gem, Menu, Shield, Sparkles, Star } from 'lucide-react';
import Brand from '../Brand.jsx';

export default function LearningHeader({
  profile,
  avatar,
  title,
  view,
  fullScreen,
  progress,
  navigationBusy,
  accountBusy,
  onNavigate,
  onOpenHero,
  onOpenShop,
  onChangeProfile,
  onExit
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef(null);
  const home = view === 'home';
  const actions = [
    { label: 'Inicio', action: () => onNavigate('home'), current: home, disabled: navigationBusy },
    { label: 'Mapa', action: () => onNavigate('map'), current: view === 'map', disabled: navigationBusy },
    { label: 'Mi héroe', action: onOpenHero, disabled: accountBusy },
    { label: 'Tienda Mágica', action: onOpenShop, disabled: accountBusy },
    { label: 'Sala de Trofeos', action: () => onNavigate('trophies'), current: view === 'trophies', disabled: navigationBusy },
    { label: 'Cambiar Perfil', action: onChangeProfile, disabled: accountBusy },
    { label: 'Cerrar sesión', action: onExit, disabled: accountBusy }
  ];

  function closeMenu() {
    setMenuOpen(false);
    menuButton.current?.focus();
  }

  return (
    <header className="learning-header">
      <div className="learning-header-title">
        {fullScreen ? (
          <Brand onHome={() => onNavigate('home')} />
        ) : home ? (
          <h2>
            <Sparkles aria-hidden="true" />
            ¡Mundo CiberHéroe!
          </h2>
        ) : title && (
          <h2>{title}</h2>
        )}
      </div>

      <div className="learning-header-controls">
        {fullScreen && (
          <div className="learning-header-stats" aria-label="Puntos y gemas">
            <div className="learning-stat learning-stat-xp">
              <Star size={17} aria-hidden="true" />
              <strong>{progress?.xp ?? '—'} XP</strong>
            </div>
            <div className="learning-stat learning-stat-gems">
              <Gem size={17} aria-hidden="true" />
              <strong>{progress?.gems ?? '—'} gemas</strong>
            </div>
          </div>
        )}

        <div className="learning-header-avatar">
          {avatar?.image ? (
            <img src={avatar.image} alt={`Avatar de ${profile.nickname}`} />
          ) : (
            <Shield aria-hidden="true" />
          )}
        </div>

        <div className="learning-mobile-nav" onKeyDown={event => {
          if (event.key === 'Escape' && menuOpen) closeMenu();
        }}>
          <button
            ref={menuButton}
            type="button"
            className="learning-menu-toggle"
            aria-label="Menú de aventuras"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(open => !open)}
          >
            <Menu size={22} aria-hidden="true" />
          </button>
          {menuOpen && (
            <nav aria-label="Navegación móvil">
              {actions.map(({ label, action, current, disabled }) => (
                <button
                  key={label}
                  type="button"
                  disabled={disabled}
                  aria-current={current ? 'page' : undefined}
                  onClick={() => {
                    closeMenu();
                    action();
                  }}
                >
                  {label}
                </button>
              ))}
            </nav>
          )}
        </div>
      </div>
    </header>
  );
}
