/**
 * Every top-level post the site owner wrote, in a compact form: chain id (for /p/<id>/<slug>), title,
 * dates, topics, picture and excerpt. Resteems aren't included.
 *
 * Loading it reads every post from the chain (bridge.get_account_posts sort `posts`, then chain ids from
 * database_api.find_comments), several MB, so it's kept in memory for 10 minutes and shared by the topic
 * counts (/api/tags), the crawler pages, the sitemap, the RSS feed and /api/archive.
 *
 * GET /api/archive: { posts } without excerpts, cached at the CDN. The article page uses it for
 * "Related posts".
 */

import { extractTags } from "../src/lib/tags.js";
import { excerpt, firstImage, shortPath, shortTitle } from "../src/lib/postText.js";
import { stripFooter } from "../src/lib/postFooter.js";
import { OWNER, rpc, errorMessage } from "./rpc.js";

export interface ArchivePost {
  /** Chain comment id; null if the lookup missed it (the post then links to /post/author/permlink) */
  id: number | null;
  permlink: string;
  /** The title, or the start of the text for untitled short-form posts */
  title: string;
  /** ISO 8601, UTC */
  created: string;
  updated: string;
  tags: string[];
  image: string | null;
  excerpt: string;
  /** Community id (hive-123456) and title, for posts published in a community */
  community: string | null;
  communityTitle: string | null;
}

/** bridge.get_account_posts rejects limits above 100 */
const PAGE = 100;
/** Safety cap: 5,000 posts */
const MAX_PAGES = 50;

interface BridgePost {
  author: string;
  permlink: string;
  title: string;
  body: string;
  created: string;
  updated: string;
  json_metadata?: { tags?: unknown; image?: unknown } | string;
  community?: string;
  community_title?: string;
}

function metaOf(p: BridgePost): { tags?: unknown; image?: unknown } {
  if (typeof p.json_metadata !== "string") return p.json_metadata ?? {};
  try {
    return JSON.parse(p.json_metadata);
  } catch {
    return {};
  }
}

/** Chain timestamps carry no zone; they are UTC */
export const utc = (t: string) => (t && !/Z$/.test(t) ? `${t}Z` : t);

/**
 * The owner's posts from bridge, newest first (sort `posts`; the start entry repeats on each next page).
 * `onPage` sees each page as it arrives, so the id lookups run while later pages load.
 */
async function ownPosts(onPage: (posts: BridgePost[]) => void): Promise<BridgePost[]> {
  const all: BridgePost[] = [];
  let start: BridgePost | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const params: Record<string, unknown> = { sort: "posts", account: OWNER, limit: PAGE };
    if (start) Object.assign(params, { start_author: start.author, start_permlink: start.permlink });
    const page = await rpc<BridgePost[]>("bridge.get_account_posts", params);
    const fresh = start ? page.filter((p) => !(p.author === start!.author && p.permlink === start!.permlink)) : page;
    all.push(...fresh);
    if (fresh.length) onPage(fresh);
    if (page.length < PAGE || !fresh.length) break;
    start = page[page.length - 1];
  }
  return all;
}

/** Chain ids by permlink, 100 per find_comments call; a failed batch leaves its posts without ids */
async function chainIds(permlinks: string[]): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  const batches: string[][] = [];
  for (let i = 0; i < permlinks.length; i += 100) batches.push(permlinks.slice(i, i + 100));
  await Promise.all(
    batches.map(async (batch) => {
      const res = await rpc<{ comments: { author: string; permlink: string; id: number }[] }>("database_api.find_comments", {
        comments: batch.map((p) => [OWNER, p]),
      }).catch(() => null);
      for (const c of res?.comments ?? []) if (c.author === OWNER && c.id) ids.set(c.permlink, c.id);
    }),
  );
  return ids;
}

async function load(): Promise<ArchivePost[]> {
  const lookups: Promise<Map<string, number>>[] = [];
  const posts = await ownPosts((page) => lookups.push(chainIds(page.map((p) => p.permlink))));
  const ids = new Map<string, number>();
  for (const found of await Promise.all(lookups)) for (const [permlink, id] of found) ids.set(permlink, id);
  return posts.map((p) => {
    const meta = metaOf(p);
    const body = stripFooter(p.body || "");
    return {
      id: ids.get(p.permlink) ?? null,
      permlink: p.permlink,
      title: p.title?.trim() || shortTitle(body),
      created: utc(p.created),
      updated: utc(p.updated || p.created),
      tags: extractTags(meta as { tags?: unknown }),
      image: firstImage(body, meta as { image?: unknown }),
      excerpt: excerpt(body, 200),
      community: p.community || null,
      communityTitle: p.community_title || null,
    };
  });
}

const MEMORY_TTL = 10 * 60 * 1000;
let memo: { at: number; posts: Promise<ArchivePost[]> } | null = null;

/** The owner's posts, newest first; at most 10 minutes old */
export function loadArchive(): Promise<ArchivePost[]> {
  if (!memo || Date.now() - memo.at > MEMORY_TTL) {
    const posts = load();
    memo = { at: Date.now(), posts };
    posts.catch(() => {
      if (memo?.posts === posts) memo = null; // retry on the next request
    });
  }
  return memo.posts;
}

/** Site path of an archived post: its short link, or the long form if its chain id is unknown */
export function archivePath(p: Pick<ArchivePost, "id" | "permlink" | "title">): string {
  return p.id ? shortPath(p.id, p.title) : `/post/${OWNER}/${p.permlink}`;
}

export async function archiveHandler(): Promise<Response> {
  try {
    const posts = (await loadArchive()).map(({ excerpt: _excerpt, ...rest }) => rest);
    return Response.json(
      { posts },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=86400" } },
    );
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
