/**
 * In-memory stale-while-revalidate for data a function instance reuses between requests (the archive,
 * About's community activity). Fresh values are returned as they are; a stale one is returned at once
 * while a refresh runs in the background (kept alive with waitUntil on Vercel); a value older than
 * `maxStale`, or none, waits for the load. A failed refresh keeps the last good value.
 */

import { waitUntil } from "@vercel/functions";

export function swrMemo<T>(load: () => Promise<T>, fresh: number, maxStale: number): () => Promise<T> {
  let last: { at: number; value: T } | null = null;
  let inflight: Promise<T> | null = null;

  const refresh = (): Promise<T> => {
    if (!inflight) {
      inflight = load()
        .then((value) => {
          last = { at: Date.now(), value };
          return value;
        })
        .catch((err) => {
          if (last) return last.value;
          throw err;
        })
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  };

  return () => {
    const age = last ? Date.now() - last.at : Infinity;
    if (last && age <= fresh) return Promise.resolve(last.value);
    if (last && age <= maxStale) {
      waitUntil(refresh());
      return Promise.resolve(last.value);
    }
    return refresh();
  };
}
