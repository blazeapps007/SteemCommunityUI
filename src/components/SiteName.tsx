import { siteConfig } from '@/config/site';

/** Site name with the first word accented, e.g. "Blaze Blogs" → <primary>Blaze</primary> Blogs. */
export function SiteName({ className = '' }: { className?: string }) {
  const [first, ...rest] = siteConfig.name.split(' ');
  return (
    <span className={`font-heading font-bold ${className}`}>
      <span className="text-primary">{first}</span>
      {rest.length > 0 && <span className="text-foreground"> {rest.join(' ')}</span>}
    </span>
  );
}
