import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { siteConfig } from '@/config/site';

/**
 * A-ADS (a-ads.com) ad units: a tall one in the right-hand column and a banner along the bottom.
 * Each is the unit's "Adaptive" iframe, sized by its box. Both can be closed; a closed ad stays
 * hidden for the rest of the browser session. Units come from siteConfig.ads ('' turns one off).
 */

const DISMISSED_KEY = 'blaze_ads_closed';

function useDismissed(slot: 'side' | 'footer') {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || '{}')[slot] === true;
    } catch {
      return false;
    }
  });
  const dismiss = () => {
    setDismissed(true);
    try {
      const closed = JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || '{}');
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify({ ...closed, [slot]: true }));
    } catch {
      /* storage unavailable: closed until the page reloads */
    }
  };
  return [dismissed, dismiss] as const;
}

function AdFrame({ unit }: { unit: string }) {
  return (
    <iframe
      data-aa={unit}
      src={`https://acceptable.a-ads.com/${unit}/?size=Adaptive`}
      title="Advertisement"
      loading="lazy"
      className="block w-full h-full border-0 overflow-hidden"
    />
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Close ad"
      title="Close ad"
      className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
    >
      <X className="h-3.5 w-3.5" />
    </button>
  );
}

/** Tall ad for the right-hand column (shown on xl screens by Layout) */
export function SideAd() {
  const unit = siteConfig.ads.side;
  const [dismissed, dismiss] = useDismissed('side');
  if (!unit || dismissed) return null;
  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between pl-3 pr-1 py-1 border-b border-border">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Advertisement</span>
        <CloseButton onClick={dismiss} />
      </div>
      <div className="h-[min(600px,calc(100vh-14rem))] min-h-[250px]">
        <AdFrame unit={unit} />
      </div>
    </div>
  );
}

/** Banner height, also published as --footer-ad-h so fixed buttons (BackToTop) can sit above it */
const FOOTER_AD_H = { mobile: 60, desktop: 90 };

/**
 * Banner along the bottom of the screen: above the mobile bottom nav, and over the content column
 * (not the left menu) on desktop. A spacer of the same height ends the page so nothing stays hidden
 * behind it.
 */
export function FooterAd() {
  const unit = siteConfig.ads.footer;
  const [dismissed, dismiss] = useDismissed('footer');
  const visible = !!unit && !dismissed;

  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement;
    const apply = () =>
      root.style.setProperty('--footer-ad-h', `${window.innerWidth >= 640 ? FOOTER_AD_H.desktop : FOOTER_AD_H.mobile}px`);
    apply();
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      root.style.removeProperty('--footer-ad-h');
    };
  }, [visible]);

  if (!visible) return null;
  return (
    <>
      <div aria-hidden className="h-[60px] sm:h-[90px]" />
      <div
        role="complementary"
        aria-label="Advertisement"
        className="fixed left-0 right-0 lg:left-56 xl:left-64 z-40 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-0 border-t border-border bg-card/95 backdrop-blur"
      >
        <div className="relative mx-auto max-w-[728px] h-[60px] sm:h-[90px] pr-8">
          <AdFrame unit={unit} />
          <div className="absolute top-1 right-0">
            <CloseButton onClick={dismiss} />
          </div>
        </div>
      </div>
    </>
  );
}
