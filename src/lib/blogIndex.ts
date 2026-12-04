/**
 * An account's blog (own posts and resteems, newest first) read from the chain's blog index,
 * `condenser_api.get_blog_entries`, with each entry loaded through `bridge.get_post`.
 *
 * Bridge's own blog listing (`bridge.get_account_posts` sort `blog`) is missing many community posts
 * (hivemind's feed cache: for @blaze.apps, 150 of 394 own posts), so it can't be paged to completeness.
 * The chain index holds every entry.
 *
 * Dependency-free: used by `server/blog.ts` (/api/blog) and, as a fallback, by the browser.
 */

export type Rpc = <T>(method: string, params: unknown) => Promise<T>;

interface BlogEntry {
  entry_id: number;
  author: string;
  permlink: string;
}

export interface BlogIndexPage<P> {
  /** bridge posts; resteems carry `reblogged_by: [account]` like bridge's blog listing */
  posts: P[];
  /** entry_id to pass as `start` for the next (older) page; null at the start of the blog */
  next: number | null;
}

/** get_blog_entries: limit ≤ 500, and when `start` is given, limit ≤ start + 1 */
const MAX_LIMIT = 500;

/**
 * One page of `account`'s blog. `start` is the entry_id to begin at (inclusive); null for the newest.
 * Entries whose post can't be loaded (e.g. deleted) are skipped.
 */
export async function fetchBlogIndexPage<P extends { reblogged_by?: string[] }>(
  rpc: Rpc,
  account: string,
  start: number | null,
  limit: number,
): Promise<BlogIndexPage<P>> {
  if (start != null && start < 0) return { posts: [], next: null };
  const n = Math.max(1, Math.min(limit, MAX_LIMIT, start == null ? MAX_LIMIT : start + 1));
  const entries = await rpc<BlogEntry[]>('condenser_api.get_blog_entries', [account, start ?? -1, n]);
  if (!entries?.length) return { posts: [], next: null };

  const load = (e: BlogEntry) => rpc<P | null>('bridge.get_post', { author: e.author, permlink: e.permlink });
  const loaded = await Promise.all(
    entries.map(async (e) => {
      let post: P | null = null;
      try {
        post = await load(e);
      } catch {
        // one retry for a flaky node; a deleted post fails again and is skipped
        post = await load(e).catch(() => null);
      }
      if (post && e.author !== account) post.reblogged_by = [account];
      return post;
    }),
  );
  const posts = loaded.filter((p): p is NonNullable<typeof p> => !!p) as P[];
  if (!posts.length) throw new Error('No blog entry could be loaded');

  const oldest = Math.min(...entries.map((e) => e.entry_id));
  return { posts, next: entries.length === n && oldest > 0 ? oldest - 1 : null };
}
