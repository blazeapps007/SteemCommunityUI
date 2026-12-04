import { useState } from 'react';
import { X } from 'lucide-react';
import { siteConfig } from '@/config/site';

/**
 * A-ADS (a-ads.com) ad in the right-hand column: the unit's "Adaptive" iframe, sized by its box.
 * It can be closed, and stays hidden for the rest of the browser session. The unit comes from
 * siteConfig.adsUnit ('' turns it off).
 */

const DISMISSED_KEY = 'blaze_ad_closed';

export function SideAd() {
  const unit = siteConfig.adsUnit;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (!unit || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      /* storage unavailable: closed until the page reloads */
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between pl-3 pr-1 py-1 border-b border-border">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Advertisement</span>
        <button
          onClick={dismiss}
          aria-label="Close ad"
          title="Close ad"
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="h-[min(600px,calc(100vh-14rem))] min-h-[250px]">
        <iframe
          data-aa={unit}
          src={`https://acceptable.a-ads.com/${unit}/?size=Adaptive`}
          title="Advertisement"
          loading="lazy"
          className="block w-full h-full border-0 overflow-hidden"
        />
      </div>
    </div>
  );
}
