import { useCallback, useSyncExternalStore } from 'react';
import { useAppStore } from '@/store/useAppStore';

/**
 * Saved posts, stored in this browser's localStorage per Steem account as a list of
 * "author/permlink" ids, newest first. Not synced between devices or browsers.
 */
const key = (username: string) => `blaze_bookmarks:${username}`;
const listeners = new Set<() => void>();
const cache = new Map<string, string[]>();

export function getBookmarkIds(username: string): string[] {
  if (!cache.has(username)) {
    let ids: string[] = [];
    try {
      ids = JSON.parse(localStorage.getItem(key(username)) || '[]');
    } catch {
      /* corrupt entry: start over */
    }
    cache.set(username, ids);
  }
  return cache.get(username)!;
}

/** Add or remove `postId`; returns whether it is now saved */
export function toggleBookmark(username: string, postId: string): boolean {
  const ids = getBookmarkIds(username);
  const saved = !ids.includes(postId);
  const next = saved ? [postId, ...ids] : ids.filter((id) => id !== postId);
  localStorage.setItem(key(username), JSON.stringify(next));
  cache.set(username, next);
  listeners.forEach((l) => l());
  return saved;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const NONE: string[] = [];

/** The signed-in user's saved post ids (empty when signed out); re-renders on change */
export function useBookmarkIds(): string[] {
  const username = useAppStore((s) => s.currentUser?.username);
  return useSyncExternalStore(subscribe, () => (username ? getBookmarkIds(username) : NONE));
}

/** [saved, toggle] for one post. `toggle` returns false when nobody is signed in. */
export function useBookmark(postId: string): [boolean, () => boolean] {
  const username = useAppStore((s) => s.currentUser?.username);
  const saved = useBookmarkIds().includes(postId);
  const toggle = useCallback(() => {
    if (!username) return false;
    toggleBookmark(username, postId);
    return true;
  }, [username, postId]);
  return [saved, toggle];
}
