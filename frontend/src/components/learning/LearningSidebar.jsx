import {
  House,
  Compass,
  Shirt,
  Store,
  Trophy,
  Users,
  LogOut,
  Shield,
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
  profile,
  avatar,
  modules = [],
  currentView,
  busy,
  isRetrying,
  onNavigate,
  onOpenHero,
  onOpenShop,
  onChangeProfile,
  onExit
}) {
  const levels = modules.flatMap(module => module.levels ?? []);

  const completed = levels.filter(
    level => level.state === 'COMPLETED'
  ).length;

  const percentage = levels.length
    ? Math.round((completed / levels.length) * 100)
    : 0;

  return (
    <aside className="child-learning-sidebar">

      <div className="learning-brand">
        <div className="learning-brand-shield">
          <Shield aria-hidden="true" />
        </div>

        <div>
          <strong>CiberHéroes</strong>
          <span>⭐ Espacio del Héroe</span>
        </div>
      </div>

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
              disabled={busy || reserved}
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