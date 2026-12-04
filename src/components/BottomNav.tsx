import { Link, useLocation } from 'react-router-dom';
import { Home, UserRound, PenSquare, Bookmark } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { isOwner } from '@/config/site';

export function BottomNav() {
  const location = useLocation();
  const { currentUser } = useAppStore();

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/';
    return location.pathname === to || location.pathname.startsWith(to + '/');
  };

  const tabs = [
    { to: '/', label: 'Blog', icon: Home },
    { to: '/about', label: 'About', icon: UserRound },
    ...(currentUser ? [{ to: '/saved', label: 'Saved', icon: Bookmark }] : []),
    ...(isOwner(currentUser?.username) ? [{ to: '/write', label: 'Write', icon: PenSquare }] : []),
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 lg:hidden bg-card border-t border-border"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <div className="flex items-stretch h-14">
        {tabs.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors min-h-[44px] ${
              isActive(to)
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className={`h-5 w-5 transition-transform ${isActive(to) ? 'scale-110' : ''}`} />
            <span className="text-[10px] font-medium">{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
