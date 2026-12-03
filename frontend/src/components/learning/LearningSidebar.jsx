import {
  House,
  Compass,
  Shirt,
  Store,
  Trophy,
  Users,
  LogOut,
  Shield,
  ShieldCheck,
  Sparkles
} from 'lucide-react';

const navigation = [
  { id: 'home', label: 'Inicio', Icon: House },
  { id: 'map', label: 'Mapa', Icon: Compass },
  { id: 'hero', label: 'Mi Héroe', Icon: Shirt },
  { id: 'shop', label: 'Tienda Mágica', Icon: Store },
  {
    id: 'trophies',
    label: 'Sala de Trofeos',
    Icon: Trophy,
    reserved: true
  }
];

export default function LearningSidebar({
  className = '',
  profile,
  avatar,
  modules = [],
  currentView,
  busy,
  isRetrying,
  shopAvailable = true,
  onNavigate,
  onOpenHero,
  onOpenShop,
  onChangeProfile,
  onExit,
  onLogoHome
}) {
  const levels = modules.flatMap(module => module.levels ?? []);

  const completed = levels.filter(
    level => level.state === 'COMPLETED'
  ).length;

  const percentage = levels.length
    ? Math.round((completed / levels.length) * 100)
    : 0;
  const BrandWrapper = onLogoHome ? 'a' : 'div';
  const brandProps = onLogoHome
    ? {
      href: '#inicio',
      'aria-label': 'CiberHéroes, inicio',
      onClick: (event) => {
        event.preventDefault();
        onLogoHome();
      }
    }
    : {};

  return (
    <aside className={`child-learning-sidebar ${className}`.trim()}>
      <BrandWrapper
        className={`learning-brand${onLogoHome ? ' learning-brand-link' : ''}`}
        {...brandProps}
      >
        <div className="learning-brand-shield">
          <ShieldCheck aria-hidden="true" />
        </div>

        <div className="learning-brand-copy">
          <strong>
            <span>Ciber</span>
            <span>Héroes</span>
            <i>.</i>
          </strong>
          <span className="learning-brand-tagline">⭐ Espacio del Héroe ⭐</span>
        </div>
      </BrandWrapper>

      <div className="child-learning-profile">
        <div className="child-profile-avatar">
          {avatar?.image ? (
            <img src={avatar.image} alt="" />
          ) : (
            <Shield aria-hidden="true" />
          )}
        </div>

        <div className="child-profile-copy">
          <strong>{profile.nickname}</strong>

          <span className="learning-profile-badge">
            <Sparkles size={11} />
            CiberHéroe
          </span>
        </div>
      </div>

      <nav aria-label="Espacio del CiberHéroe">
        {navigation.map(
          ({ id, label, Icon, reserved }, index) => (
            <button
              key={id}
              type="button"
              aria-current={
                currentView === id
                  ? 'page'
                  : undefined
              }
              disabled={busy || reserved || (id === 'shop' && !shopAvailable)}
              title={
                id === 'shop' && !shopAvailable
                  ? 'La tienda requiere una sesión infantil activa.'
                  : undefined
              }
              onClick={() => {
                if (id === 'hero') onOpenHero();
                else if (id === 'shop') onOpenShop();
                else onNavigate(id);
              }}
            >
              <span className={`sidebar-icon sidebar-icon-${index + 1}`}>
                <Icon aria-hidden="true" />
              </span>

              <span>{index + 1}. {label}</span>
            </button>
          )
        )}
      </nav>

      <div className="learning-sidebar-bottom">

        <div className="learning-security-progress">
          <div className="learning-security-label">
            <strong>Escudo CiberSeguro</strong>
            <span>{percentage}%</span>
          </div>

          <div
            className="learning-security-track"
            role="progressbar"
            aria-label="Escudo CiberSeguro"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percentage}
          >
            <span style={{ width: `${percentage}%` }} />
          </div>
        </div>

        <div className="child-learning-account">
          <button
            type="button"
            onClick={onChangeProfile}
            disabled={busy || isRetrying}
          >
            <Users />
            Cambiar Perfil
          </button>

          <button
            type="button"
            className="learning-logout"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            onClick={onExit}
            disabled={busy || isRetrying}
          >
            <LogOut />
          </button>
        </div>

      </div>
    </aside>
  );
}