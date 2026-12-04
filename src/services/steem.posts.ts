import { siteConfig } from '@/config/site';
import { steemRpc } from './steem.rpc';
import { fetchAccounts } from './steem.accounts';
import { fetchSbdPrice } from './sbd-price';
import { stripFooter } from '@/lib/postFooter';
import { getAvatarUrl } from './avatar';
import type { Post } from './api.interface';

/** Raw post from bridge.get_account_posts / condenser_api.get_content */
interface SteemRankedPost {
  post_id: number;
  author: string;
  permlink: string;
  title: string;
  body: string;
  json_metadata: string | { tags?: string[]; image?: string[]; links?: string[] };
  created: string;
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
}

function extractImage(post: SteemRankedPost, meta: PostMeta): string {
  if (meta.image && meta.image.length > 0) {
    return meta.image[0];
  }
  const imgMatch = post.body.match(/https?:\/\/[^\s")<]+\.(?:jpg|jpeg|png|gif|webp)/i);
  return imgMatch ? imgMatch[0] : 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=600';
}

function extractTags(meta: PostMeta): string[] {
  // Drop community IDs (hive-123456) — they're categories, not topics
  const tags = Array.isArray(meta.tags) ? meta.tags : [];
  return [...new Set(tags.filter(t => typeof t === 'string' && t && !/^hive-\d+$/.test(t)).map(t => t.toLowerCase()))];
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

function extractExcerpt(body: string): string {
  // Strip HTML and markdown, take first 200 chars
  const plain = body
    .replace(/<[^>]+>/g, '')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\[([^\]]*)\]\(.*?\)/g, '$1')
    .replace(/[#*_~`>|\\-]{1,3}/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 200 ? plain.slice(0, 200) + '…' : plain;
}

/** Title for untitled short-form posts (e.g. "spark-…" microposts): the start of the text. */
function shortTitle(body: string): string {
  const text = extractExcerpt(body).replace(/…$/, '');
  if (!text) return 'Untitled';
  if (text.length <= 80) return text;
  const cut = text.slice(0, 80);
  return cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : 80) + '…';
}

function estimateReadingTime(body: string): number {
  const words = body.split(/\s+/).length;
  return Math.max(1, Math.round(words / 200));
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
    excerpt: extractExcerpt(body),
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

/** Fetch a single post by author/permlink */
export async function fetchPost(author: string, permlink: string, observer?: string | null): Promise<Post> {
  const [raw, sbdToUsd] = await Promise.all([
    steemRpc<SteemRankedPost>('condenser_api.get_content', [author, permlink]),
    fetchSbdPrice(),
  ]);
  const post = mapPost(raw, sbdToUsd, observer ?? undefined);
  const enriched = await enrichPostsWithProfiles([post]);
  return enriched[0];
}

/**
 * `blog`  — everything on the account's blog, including resteems.
 * `posts` — only top-level posts the account authored.
 */
export type BlogSort = 'blog' | 'posts';

export interface BlogCursor {
  author: string;
  permlink: string;
}

export interface BlogPage {
  posts: Post[];
  /** Pass back to fetch the next page; null when the blog is exhausted. */
  next: BlogCursor | null;
}

/** bridge.get_account_posts rejects limits above 100 */
const BRIDGE_MAX_LIMIT = 100;

/**
 * Fetch one page of an account's blog via bridge.get_account_posts.
 * The bridge returns the start entry again as the first item of the next page, so one
 * extra row is requested and the duplicate dropped.
 */
export async function fetchBlogPage(
  sort: BlogSort = 'blog',
  limit = 20,
  observer?: string | null,
  start?: BlogCursor | null,
  account: string = siteConfig.ownerAccount,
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
const ARCHIVE_MAX_PAGES = 5;
let archivePromise: Promise<Post[]> | null = null;

/**
 * The owner's most recent blog entries (up to 500, resteems included), fetched once per
 * page load. Used for the tag pages, sidebar topics, search, and the About page.
 */
export function fetchBlogArchive(): Promise<Post[]> {
  if (!archivePromise) {
    archivePromise = (async () => {
      const all: Post[] = [];
      let cursor: BlogCursor | null = null;
      for (let i = 0; i < ARCHIVE_MAX_PAGES; i++) {
        const page = await fetchBlogPage('blog', ARCHIVE_PAGE_SIZE, null, cursor);
        all.push(...page.posts);
        if (!page.next) break;
        cursor = page.next;
      }
      return all;
    })().catch((err) => {
      archivePromise = null; // allow a retry on the next call
      throw err;
    });
  }
  return archivePromise;
}

/** The owner's own posts (resteems excluded) that carry `tag` — matches the counts from topTags. */
export async function fetchBlogPostsByTag(tag: string): Promise<Post[]> {
  const posts = await fetchBlogArchive();
  const t = tag.toLowerCase();
  return posts.filter(p => !p.rebloggedBy && p.tags.includes(t));
}

/** Most-used tags across the owner's own (non-resteemed) posts. */
export function topTags(posts: Post[], limit = 10): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of posts) {
    if (p.rebloggedBy) continue;
    for (const t of p.tags) counts.set(t, (counts.get(t) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tag, count]) => ({ tag, count }));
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
