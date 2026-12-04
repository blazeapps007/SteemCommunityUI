/**
 * GET /api/tags: every topic tag on the site owner's own posts with its post count, most used first,
 * as { tags: [{ tag, count }], posts }. Resteems don't count.
 *
 * Counting needs every post (about 4 MB from the chain), so it runs here and the CDN keeps the small
 * result: fresh for 10 minutes, then served stale while it refreshes in the background.
 */

import { countTags, extractTags } from "../src/lib/tags.js";
import { OWNER, rpc, errorMessage } from "./rpc.js";

/** bridge.get_account_posts rejects limits above 100 */
const PAGE = 100;
/** Safety cap: 5,000 posts */
const MAX_PAGES = 50;

interface BridgePost {
  author: string;
  permlink: string;
  json_metadata?: { tags?: unknown } | string;
}

function metaOf(p: BridgePost): { tags?: unknown } {
  if (typeof p.json_metadata !== "string") return p.json_metadata ?? {};
  try {
    return JSON.parse(p.json_metadata);
  } catch {
    return {};
  }
}

/** Every top-level post the owner wrote (sort `posts`; the start entry repeats on each next page) */
async function ownPosts(): Promise<BridgePost[]> {
  const all: BridgePost[] = [];
  let start: BridgePost | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const params: Record<string, unknown> = { sort: "posts", account: OWNER, limit: PAGE };
    if (start) Object.assign(params, { start_author: start.author, start_permlink: start.permlink });
    const page = await rpc<BridgePost[]>("bridge.get_account_posts", params);
    const fresh = start ? page.filter((p) => !(p.author === start!.author && p.permlink === start!.permlink)) : page;
    all.push(...fresh);
    if (page.length < PAGE || !fresh.length) break;
    start = page[page.length - 1];
  }
  return all;
}

/** Also kept in memory for 10 minutes, for warm instances and the local dev server (no CDN there) */
const MEMORY_TTL = 10 * 60 * 1000;
let memo: { at: number; body: Promise<{ tags: ReturnType<typeof countTags>; posts: number }> } | null = null;

function countOwnTags() {
  if (!memo || Date.now() - memo.at > MEMORY_TTL) {
    const body = ownPosts().then((posts) => ({ tags: countTags(posts.map((p) => extractTags(metaOf(p)))), posts: posts.length }));
    memo = { at: Date.now(), body };
    body.catch(() => {
      if (memo?.body === body) memo = null; // retry on the next request
    });
  }
  return memo.body;
}

export async function tagsHandler(): Promise<Response> {
  try {
    return Response.json(
      await countOwnTags(),
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=86400" } },
    );
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
