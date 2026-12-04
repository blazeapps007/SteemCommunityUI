import { Link, useLocation } from 'react-router-dom';
import { Home, UserRound, PenSquare, Hash } from 'lucide-react';
import { siteConfig, isOwner, frontendProfileUrl } from '@/config/site';
import { useAppStore } from '@/store/useAppStore';
import { useBlogTags } from '@/hooks/useOwner';

const blogNav = [
  { to: '/', label: 'Blog', icon: Home },
  { to: '/about', label: 'About Me', icon: UserRound },
];

interface LeftSidebarProps {
  className?: string;
}

export function LeftSidebar({ className = '' }: LeftSidebarProps) {
  const location = useLocation();
  const { currentUser } = useAppStore();
  const tags = useBlogTags(10);

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/';
    return location.pathname === to || location.pathname.startsWith(to + '/');
  };

  return (
    <aside className={`flex flex-col h-full overflow-y-auto ${className}`}>
      <nav className="flex-1 space-y-0.5 px-2 py-3">
        <SidebarSection label={siteConfig.name}>
          {blogNav.map(item => (
            <SidebarLink key={item.to} to={item.to} label={item.label} icon={item.icon} active={isActive(item.to)} />
          ))}
          {isOwner(currentUser?.username) && (
            <SidebarLink to="/write" label="Write" icon={PenSquare} active={isActive('/write')} />
          )}
        </SidebarSection>

        {tags.length > 0 && (
          <SidebarSection label="Topics">
            {tags.map(({ tag, count }) => (
              <Link
                key={tag}
                to={`/tag/${tag}`}
                className={`flex items-center gap-2.5 px-3 py-1.5 rounded-md text-sm transition-colors ${
                  location.pathname === `/tag/${tag}`
                    ? 'text-primary bg-primary/10 font-medium'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                }`}
              >
                <Hash className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono truncate flex-1">{tag}</span>
                <span className="text-[10px] font-mono text-muted-foreground/70">{count}</span>
              </Link>
            ))}
          </SidebarSection>
        )}
      </nav>

      <div className="px-4 py-4 border-t border-border">
        <p className="text-[10px] text-muted-foreground font-mono leading-relaxed">
          © {new Date().getFullYear()} {siteConfig.name}<br />
          <a
            href={frontendProfileUrl(siteConfig.ownerAccount)}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary transition-colors"
          >
            @{siteConfig.ownerAccount}
          </a>{' '}
          on the Steem blockchain
        </p>
      </div>
    </aside>
  );
}

function SidebarSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="pb-2">
      <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
        {label}
      </p>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function SidebarLink({ to, label, icon: Icon, active }: { to: string; label: string; icon: React.ElementType; active: boolean }) {
  return (
    <Link
      to={to}
      className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-all duration-100 ${
        active
          ? 'text-primary bg-primary/10'
          : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {label}
    </Link>
  );
}
