import { siteConfig } from '@/config/site';

interface AppLogoProps {
  className?: string;
}

/** The site logo (public/logo-192.png; full size at public/logo.png). */
export function AppLogo({ className = 'h-7 w-7' }: AppLogoProps) {
  return <img src="/logo-192.png" alt={siteConfig.name} className={`${className} object-contain`} />;
}
