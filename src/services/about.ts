import type { RawAccount } from './steem.accounts';
import type { CommunityGroups } from '@/lib/communityActivity';

/** /api/about (server/about.ts): the About page's data, cached at the CDN */
export interface AboutSummary {
  account: RawAccount;
  followCount: { follower_count: number; following_count: number };
  communities: CommunityGroups;
  /** false when posts or comments couldn't be read (communities then count less) */
  complete: boolean;
}

/** One request is shared by the About queries that load together */
const REUSE = 60 * 1000;
let last: { at: number; summary: Promise<AboutSummary | null>; incomplete?: boolean } | null = null;

/**
 * The About summary, or null when /api/about isn't served or fails (callers then read the chain themselves).
 * An incomplete one (the server was still loading) isn't reused: the next call asks again.
 */
export function fetchAboutSummary(): Promise<AboutSummary | null> {
  if (!last || last.incomplete || Date.now() - last.at > REUSE) {
    const entry: NonNullable<typeof last> = {
      at: Date.now(),
      summary: (async () => {
        try {
          const res = await fetch('/api/about');
          // Without the API (e.g. `vite preview`) the SPA fallback answers with HTML
          if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return null;
          const summary = (await res.json()) as AboutSummary;
          if (!summary?.account || !summary.communities) return null;
          entry.incomplete = !summary.complete;
          return summary;
        } catch {
          return null;
        }
      })(),
    };
    last = entry;
  }
  return last.summary;
}
