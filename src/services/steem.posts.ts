import { siteConfig } from '@/config/site';
import { steemRpc } from './steem.rpc';
import { fetchAccounts } from './steem.accounts';
import { fetchSbdPrice } from './sbd-price';
import { stripFooter } from '@/lib/postFooter';
import { getAvatarUrl } from './avatar';
import type { Post } from './api.interface';
import { searchByChainId } from '@/lib/chainIdSearch';
import { fetchBlogIndexPage, type BlogIndexPage } from '@/lib/blogIndex';
import { countTags, extractTags, type TagCount } from '@/lib/tags';
import { excerpt, firstImage, shortTitle } from '@/lib/postText';

/** Raw post from bridge.get_account_posts / condenser_api.get_content */
interface SteemRankedPost {
  post_id: number;
  /** Chain comment id — condenser_api.get_content only */
  id?: number;
  author: string;
  permlink: string;
  title: string;
  body: string;
  json_metadata: string | { tags?: string[]; image?: string[]; links?: string[] };
  created: string;
  /** Last edit: `last_update` from condenser_api, `updated` from bridge */
  last_update?: string;
  updated?: string;
  children: number;
  net_rshares: number;
  payout: number;
  pending_payout_value: string;
  author_reputation: number | string;
  stats?: { total_votes: number; is_pinned: boolean };
  net_votes?: number;
  active_votes: { voter: string; rshares: string }[];
  beneficiaries: { account: string; weight: number }[];
  url: string;
  community?: string;
  community_title?: string;
  author_role?: string;
  author_title?: string;
  /** Present on blog entries that the blog owner resteemed */
  reblogged_by?: string[];
  /** 0 for top-level posts, n for a reply n levels down */
  depth?: number;
  parent_author?: string;
  /** Thread root — condenser_api.get_content only (bridge has it only inside `url`) */
  root_author?: string;
  root_permlink?: string;
}

function extractImage(post: SteemRankedPost, meta: PostMeta): string {
  return firstImage(post.body, meta) || 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=600';
}

interface PostMeta {
  tags?: string[];
  image?: string[];
  app?: string;
  wox_type?: string;
  polls?: { question: string; options: string[]; end_time?: string; preferred_interpretation?: string }[];
}

function parseMeta(post: SteemRankedPost): PostMeta {
  if (typeof post.json_metadata === 'string') {
    try { return JSON.parse(post.json_metadata); } catch { return {}; }
  }
  return post.json_metadata as any || {};
}

function detectPostType(meta: PostMeta): 'post' | 'poll' | 'forum' {
  if (meta.polls && meta.polls.length > 0) return 'poll';
  if (meta.wox_type === 'forum_thread') return 'forum';
  return 'post';
}

function estimateReadingTime(body: string): number {
  const words = body.split(/\s+/).length;
  return Math.max(1, Math.round(words / 200));
}

/** The thread's root post: explicit on get_content, else parsed from the url (/cat/@root/permlink#@author/permlink) */
function rootOf(raw: SteemRankedPost): { author: string; permlink: string } | undefined {
  if (raw.root_author && raw.root_permlink) return { author: raw.root_author, permlink: raw.root_permlink };
  const m = raw.url?.split('#')[0].match(/@([^/]+)\/([^/?#]+)$/);
  return m ? { author: m[1], permlink: m[2] } : undefined;
}

function mapPost(raw: SteemRankedPost, sbdToUsd: number, currentUsername?: string): Post {
  const payout = parseFloat(raw.pending_payout_value) || raw.payout || 0;
  const meta = parseMeta(raw);
  const postType = detectPostType(meta);
  const body = stripFooter(raw.body);

  let userVote = 0;
  if (currentUsername && raw.active_votes) {
    const myVote = raw.active_votes.find(v => v.voter === currentUsername);
    if (myVote) userVote = Number(myVote.rshares) >= 0 ? 1 : -1;
  }

  // Extract poll options from metadata if this is a poll post
  let pollOptions: { label: string; votes: number }[] | undefined;
  let pollTotalVotes: number | undefined;
  if (postType === 'poll' && meta.polls?.[0]?.options) {
    pollOptions = meta.polls[0].options.map((label: string) => ({ label, votes: 0 }));
    pollTotalVotes = 0;
  }

  return {
    id: `${raw.author}/${raw.permlink}`,
    title: raw.title?.trim() || shortTitle(body),
    body,
    excerpt: excerpt(body),
    coverImage: extractImage(raw, meta),
    author: {
      id: raw.author,
      username: raw.author,
      displayName: raw.author,
      avatar: getAvatarUrl(raw.author),
      bio: '',
      joinedDate: '',
      reputation: Math.round(Number(raw.author_reputation) > 1e15 ? Math.log10(Number(raw.author_reputation)) * 9 - 56 : Number(raw.author_reputation)),
      followers: 0,
      following: 0,
      postCount: 0,
      steemPower: 0,
      steemBalance: 0,
      sbdBalance: 0,
      communityTitle: raw.author_title || undefined,
      communityRole: raw.author_role || undefined,
    },
    tags: extractTags(meta),
    createdAt: raw.created + 'Z',
    updatedAt: (raw.last_update || raw.updated || raw.created) + 'Z',
    readingTime: estimateReadingTime(raw.body),
    votes: raw.stats?.total_votes ?? raw.net_votes ?? raw.active_votes?.length ?? 0,
    userVote,
    commentCount: raw.children,
    bookmarked: false,
    payout: payout * sbdToUsd,
    postType,
    pollOptions,
    pollTotalVotes,
    rebloggedBy: raw.reblogged_by?.[0],
    postId: raw.id || undefined,
    depth: raw.depth ?? 0,
    parentAuthor: raw.parent_author || undefined,
    root: rootOf(raw),
    community: raw.community || undefined,
    communityTitle: raw.community_title || undefined,
  };
}

/** Enrich posts with real profile display names from account data */
async function enrichPostsWithProfiles(posts: Post[]): Promise<Post[]> {
  const uniqueAuthors = [...new Set(posts.map(p => p.author.username))];
  if (uniqueAuthors.length === 0) return posts;

  try {
    const profiles = await fetchAccounts(uniqueAuthors);
    const profileMap = new Map(profiles.map(p => [p.account, p]));

    return posts.map(post => {
      const profile = profileMap.get(post.author.username);
      if (profile) {
        return {
          ...post,
          author: {
            ...post.author,
            displayName: profile.name || post.author.username,
            avatar: profile.profileImage || post.author.avatar,
            reputation: profile.reputation,
          },
        };
      }
      return post;
    });
  } catch {
    return posts; // fallback to unenriched
  }
}

/**
 * Fetch a single post by author/permlink (condenser_api.get_content, which also gives the chain id
 * used in short links).
 */
export async function fetchPost(author: string, permlink: string, observer?: string | null): Promise<Post> {
  const [raw, sbdToUsd] = await Promise.all([
    steemRpc<SteemRankedPost>('condenser_api.get_content', [author, permlink]),
    fetchSbdPrice(),
  ]);
  if (!raw?.author) throw new Error('Post not found');
  const post = mapPost(raw, sbdToUsd, observer ?? undefined);
  // Short links cover the owner's own top-level posts — the ones resolveShortId can search
  post.shortLink = !!post.postId && raw.depth === 0 && author === siteConfig.ownerAccount;
  if (post.shortLink) rememberShortLink(post.postId!, { author, permlink });
  const enriched = await enrichPostsWithProfiles([post]);
  return enriched[0];
}

/**
 * `blog`  — everything on the account's blog, including resteems.
 * `posts` — only top-level posts the account authored.
 * `comments` — replies the account wrote, newest first.
 */
export type BlogSort = 'blog' | 'posts' | 'comments';

/** A post reference; also where a bridge listing continues */
export interface BlogCursor {
  author: string;
  permlink: string;
}

/** Bridge listings continue from a post; the owner's blog (chain index) from an entry id */
export type FeedCursor = BlogCursor | { entryId: number };

export interface BlogPage {
  posts: Post[];
  /** Pass back to fetch the next page; null when the blog is exhausted. */
  next: FeedCursor | null;
}

/** bridge.get_account_posts rejects limits above 100 */
const BRIDGE_MAX_LIMIT = 100;

/**
 * One page of the owner's blog (`blog`), own posts (`posts`) or comments (`comments`).
 *
 * The owner's blog comes from the chain's blog index (/api/blog, or the same code in the browser
 * when that API isn't served), because bridge's `blog` listing misses many community posts.
 * Everything else pages through bridge.get_account_posts.
 */
export async function fetchBlogPage(
  sort: BlogSort = 'blog',
  limit = 20,
  observer?: string | null,
  start?: FeedCursor | null,
  account: string = siteConfig.ownerAccount,
): Promise<BlogPage> {
  const page = sort === 'blog' && account === siteConfig.ownerAccount && !(start && 'author' in start)
    ? await fetchOwnerBlogPage(limit, observer, start && 'entryId' in start ? start.entryId : null)
    : await fetchBridgePage(sort, limit, observer, start && 'author' in start ? start : null, account);
  // Links to the owner's posts go straight to /p/<chain id>
  await attachShortLinks(page.posts);
  return page;
}

async function fetchOwnerBlogPage(limit: number, observer: string | null | undefined, start: number | null): Promise<BlogPage> {
  const loadIndex = async (): Promise<BlogIndexPage<SteemRankedPost>> => {
    try {
      const qs = new URLSearchParams({ limit: String(limit) });
      if (start != null) qs.set('start', String(start));
      const res = await fetch(`/api/blog?${qs}`);
      // Without the API (e.g. `vite preview`) the SPA fallback answers with HTML
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) throw new Error('no /api/blog');
      return await res.json();
    } catch {
      return fetchBlogIndexPage<SteemRankedPost>((m, p) => steemRpc(m, p as Record<string, unknown> | unknown[]), siteConfig.ownerAccount, start, limit);
    }
  };
  const [page, sbdToUsd] = await Promise.all([loadIndex(), fetchSbdPrice()]);
  const posts = await enrichPostsWithProfiles(page.posts.map(r => mapPost(r, sbdToUsd, observer ?? undefined)));
  return { posts, next: page.next == null ? null : { entryId: page.next } };
}

/**
 * One page of a bridge.get_account_posts listing. The bridge returns the start entry again as
 * the first item of the next page, so one extra row is requested and the duplicate dropped.
 */
async function fetchBridgePage(
  sort: BlogSort,
  limit: number,
  observer: string | null | undefined,
  start: BlogCursor | null,
  account: string,
): Promise<BlogPage> {
  const params: Record<string, unknown> = {
    sort,
    account,
    limit: Math.min(start ? limit + 1 : limit, BRIDGE_MAX_LIMIT),
    observer: observer ?? null,
  };
  if (start) {
    params.start_author = start.author;
    params.start_permlink = start.permlink;
  }

  const [raw, sbdToUsd] = await Promise.all([
    steemRpc<SteemRankedPost[]>('bridge.get_account_posts', params),
    fetchSbdPrice(),
  ]);

  const requested = params.limit as number;
  const last = raw[raw.length - 1];
  const next = raw.length === requested && last ? { author: last.author, permlink: last.permlink } : null;

  const page = start
    ? raw.filter(r => !(r.author === start.author && r.permlink === start.permlink))
    : raw;

  const posts = await enrichPostsWithProfiles(page.map(r => mapPost(r, sbdToUsd, observer ?? undefined)));
  return { posts, next };
}

const ARCHIVE_PAGE_SIZE = BRIDGE_MAX_LIMIT;
/** Resteems are read from the most recent 5 blog pages */
const ARCHIVE_MAX_PAGES = 5;
/** Safety cap for listing every own post (100 per page) */
const OWN_POSTS_MAX_PAGES = 50;
let archivePromise: Promise<Post[]> | null = null;

/** Pages through a bridge listing (for `blog`, only its resteems are used: it has all of those) */
async function collectPages(sort: BlogSort, maxPages: number): Promise<Post[]> {
  const all: Post[] = [];
  let cursor: BlogCursor | null = null;
  for (let i = 0; i < maxPages; i++) {
    const page = await fetchBridgePage(sort, ARCHIVE_PAGE_SIZE, null, cursor, siteConfig.ownerAccount);
    all.push(...page.posts);
    if (!page.next || !('author' in page.next)) break;
    cursor = page.next;
  }
  return all;
}

/**
 * Every post the owner wrote, plus the resteems on their recent blog pages, newest first
 * (resteems by their original date). Fetched once per page load; used for tag pages, sidebar
 * topics, search, and the About page (community activity).
 *
 * Own posts come from the `posts` listing because the bridge `blog` listing skips some of them.
 */
export function fetchBlogArchive(): Promise<Post[]> {
  if (!archivePromise) {
    archivePromise = (async () => {
      const [own, blog] = await Promise.all([
        collectPages('posts', OWN_POSTS_MAX_PAGES),
        collectPages('blog', ARCHIVE_MAX_PAGES),
      ]);
      const resteems = blog.filter(p => p.rebloggedBy);
      await attachShortLinks(own);
      return [...own, ...resteems].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    })().catch((err) => {
      archivePromise = null; // allow a retry on the next call
      throw err;
    });
  }
  return archivePromise;
}

/** Safety cap for listing the owner's comments (100 per page) */
const COMMENTS_MAX_PAGES = 20;
let commentsPromise: Promise<Post[]> | null = null;

/** Every comment the owner wrote (up to 2,000), newest first, once per page load. Used for community activity. */
export function fetchOwnComments(): Promise<Post[]> {
  if (!commentsPromise) {
    commentsPromise = collectPages('comments', COMMENTS_MAX_PAGES).catch((err) => {
      commentsPromise = null;
      throw err;
    });
  }
  return commentsPromise;
}

// ── Short links: /p/<chain id> ──────────────────────────────────────────────

const SHORT_LINKS_KEY = 'blaze_short_links';

function readShortLinks(): Record<string, BlogCursor> {
  try {
    return JSON.parse(localStorage.getItem(SHORT_LINKS_KEY) || '{}');
  } catch {
    return {};
  }
}

/** Remember several chain id → post pairs in one write */
function rememberShortLinks(refs: Record<number, BlogCursor>): void {
  if (!Object.keys(refs).length) return;
  try {
    localStorage.setItem(SHORT_LINKS_KEY, JSON.stringify({ ...readShortLinks(), ...refs }));
  } catch {
    /* storage unavailable */
  }
}

/** Remember chain id → post, so revisiting a short link needs no search */
export function rememberShortLink(chainId: number, ref: BlogCursor): void {
  try {
    const links = readShortLinks();
    if (links[chainId]?.permlink === ref.permlink) return;
    links[chainId] = ref;
    localStorage.setItem(SHORT_LINKS_KEY, JSON.stringify(links));
  } catch {
    /* storage unavailable: resolving still works, just without the cache */
  }
}

/** The owner's own top-level posts: the ones with a /p/<chain id> short link */
function hasShortLink(p: Post): boolean {
  return p.author.username === siteConfig.ownerAccount && !p.rebloggedBy && !p.depth;
}

/** Post.id is "author/permlink" */
function permlinkOf(p: Post): string {
  return p.id.slice(p.id.indexOf('/') + 1);
}

/** /api/post-ids answers up to 50 permlinks per request */
const POST_IDS_BATCH = 50;

/**
 * Gives the owner's posts in `posts` their chain id and short link (in place), so links to them go
 * straight to /p/<id> instead of /post/author/permlink. Ids come from the post itself (the blog index
 * includes them), the short-link cache, or /api/post-ids. A post whose id can't be found keeps
 * its long link, and ArticlePage swaps in the short one after it loads.
 */
export async function attachShortLinks(posts: Post[]): Promise<void> {
  const cached = new Map(Object.entries(readShortLinks()).map(([id, ref]) => [`${ref.author}/${ref.permlink}`, Number(id)]));
  const learned: Record<number, BlogCursor> = {};
  const missing: Post[] = [];
  for (const p of posts) {
    if (!hasShortLink(p)) continue;
    p.postId ??= cached.get(p.id);
    if (p.postId) {
      p.shortLink = true;
      if (!cached.has(p.id)) learned[p.postId] = { author: p.author.username, permlink: permlinkOf(p) };
    } else {
      missing.push(p);
    }
  }

  for (let i = 0; i < missing.length; i += POST_IDS_BATCH) {
    const batch = missing.slice(i, i + POST_IDS_BATCH);
    // Sorted, so the same set of posts hits the same CDN-cached URL
    const permlinks = [...new Set(batch.map(p => permlinkOf(p)))].sort();
    try {
      const res = await fetch(`/api/post-ids?permlinks=${permlinks.join(',')}`);
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) break;
      const { ids } = (await res.json()) as { ids: Record<string, number> };
      for (const p of batch) {
        const id = ids[permlinkOf(p)];
        if (!id) continue;
        p.postId = id;
        p.shortLink = true;
        learned[id] = { author: p.author.username, permlink: permlinkOf(p) };
      }
    } catch {
      break; // no API (e.g. `vite preview`) or offline: keep the long links
    }
  }
  rememberShortLinks(learned);
}

const chainIds = new Map<string, Promise<number | null>>();

function fetchChainId(ref: BlogCursor): Promise<number | null> {
  const k = `${ref.author}/${ref.permlink}`;
  if (!chainIds.has(k)) {
    chainIds.set(
      k,
      steemRpc<{ id?: number }>('condenser_api.get_content', [ref.author, ref.permlink])
        .then(r => r?.id ?? null)
        .catch(() => { chainIds.delete(k); return null; }),
    );
  }
  return chainIds.get(k)!;
}

interface BlogEntry {
  author: string;
  permlink: string;
  entry_id: number;
}

/**
 * The owner's own posts, oldest first — the order chain ids are assigned in. Read from the chain's
 * blog index (condenser_api.get_blog_entries: ~170 bytes per entry), which is complete; the bridge
 * `blog` listing has been seen to skip posts.
 */
async function ownPostsOldestFirst(): Promise<BlogCursor[]> {
  const own: BlogEntry[] = [];
  let start = -1; // -1 = newest entry; the API rejects a limit above start + 1
  for (let i = 0; i < 50; i++) {
    const limit = start < 0 ? 500 : Math.min(500, start + 1);
    const page = await steemRpc<BlogEntry[]>('condenser_api.get_blog_entries', [siteConfig.ownerAccount, start, limit]);
    own.push(...page.filter(e => e.author === siteConfig.ownerAccount));
    const oldest = page[page.length - 1]?.entry_id ?? 0;
    if (page.length < limit || oldest <= 0) break;
    start = oldest - 1;
  }
  return own.sort((x, y) => x.entry_id - y.entry_id).map(({ author, permlink }) => ({ author, permlink }));
}

/**
 * Resolve a short link (/p/<chain id>) to one of the owner's posts: from this browser's cache,
 * else by a k-ary search over their posts (see searchByChainId). Null if it is not theirs.
 */
export async function resolveShortId(chainId: number): Promise<BlogCursor | null> {
  const cached = readShortLinks()[chainId];
  if (cached) return cached;
  const found = await searchByChainId(await ownPostsOldestFirst(), fetchChainId, chainId);
  if (found) rememberShortLink(chainId, found);
  return found;
}

/** The owner's own posts (resteems excluded) that carry `tag` — matches the counts from topTags. */
export async function fetchBlogPostsByTag(tag: string): Promise<Post[]> {
  const posts = await fetchBlogArchive();
  const t = tag.toLowerCase();
  return posts.filter(p => !p.rebloggedBy && p.tags.includes(t));
}

/** Most-used tags across the owner's own (non-resteemed) posts. */
export function topTags(posts: Post[], limit = 10): TagCount[] {
  return countTags(posts.filter(p => !p.rebloggedBy).map(p => p.tags)).slice(0, limit);
}

/**
 * Every topic on the owner's own posts with its count, most used first. Read from /api/tags (counted
 * on the server and cached at the CDN); without that API, counted here from the blog archive.
 */
export async function fetchBlogTags(): Promise<TagCount[]> {
  try {
    const res = await fetch('/api/tags');
    if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
      const { tags } = (await res.json()) as { tags: TagCount[] };
      if (Array.isArray(tags)) return tags;
    }
  } catch {
    /* fall through to the archive */
  }
  return topTags(await fetchBlogArchive(), Infinity);
}

/** One of the owner's posts in the compact list from /api/archive (server/archive.ts) */
export interface IndexedPost {
  id: number | null;
  permlink: string;
  title: string;
  created: string;
  updated: string;
  tags: string[];
  image: string | null;
  community: string | null;
  communityTitle: string | null;
}

/**
 * Every one of the owner's own posts, compactly (no bodies), from /api/archive. Cached at the CDN;
 * empty when that API isn't served. Used for "Related posts".
 */
export async function fetchPostIndex(): Promise<IndexedPost[]> {
  try {
    const res = await fetch('/api/archive');
    if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
      const { posts } = (await res.json()) as { posts: IndexedPost[] };
      if (Array.isArray(posts)) return posts;
    }
  } catch {
    /* no related posts */
  }
  return [];
}

/** Top-level posts authored by any account (used by /user/:username). */
export async function fetchAccountPosts(
  account: string,
  limit = 100,
  observer?: string | null,
): Promise<Post[]> {
  const { posts } = await fetchBlogPage('posts', limit, observer, null, account);
  return posts;
}
