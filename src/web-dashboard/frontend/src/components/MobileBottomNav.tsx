import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, AlertTriangle, Navigation, Map } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const MobileBottomNav: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  const items = [
    { path: '/citizen', label: t('nav.home'), icon: Home },
    { path: '/citizen/sos', label: t('nav.sos'), icon: AlertTriangle, isDanger: true },
    { path: '/citizen/route-watch', label: t('nav.routes'), icon: Navigation },
    { path: '/citizen/map', label: t('nav.map'), icon: Map },
  ];

  const isActive = (path: string) => location.pathname === path;
  const isCitizenRoute =
    location.pathname === '/citizen' || location.pathname.startsWith('/citizen/');

  if (!isCitizenRoute) return null;

  return (
    <nav
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-gradient-to-r from-indigo-600 via-indigo-600 to-violet-600 text-white rounded-t-3xl shadow-[0_-8px_30px_rgba(79,70,229,0.28)] border-t border-white/15"
      aria-label={t('nav.mobileBottom')}
    >
      <div className="grid grid-cols-4 items-center px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl transition-all ${
                active
                  ? 'bg-white/20 text-white shadow-inner'
                  : 'text-indigo-100/85 hover:text-white hover:bg-white/10'
              }`}
            >
              <div
                className={`relative flex items-center justify-center ${
                  item.isDanger && !active ? 'text-rose-200' : ''
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.isDanger && (
                  <span className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-indigo-600" />
                )}
              </div>
              <span className="text-[10px] font-medium mt-1 leading-none tracking-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default MobileBottomNav;
