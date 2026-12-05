/**
 * GET /api/about: what the About page needs in one small response, so the browser doesn't read the
 * whole archive and every comment from the chain itself:
 * - `account`: the owner's account fields the profile is parsed from (condenser_api.get_accounts)
 * - `followCount`: follower and following counts
 * - `communities`: the owner's communities grouped and ordered by activity (src/lib/communityActivity.ts),
 *   from their subscriptions, their posts (server/archive.ts) and their comments
 *
 * Profile, follow counts and subscriptions are read on every call (three quick RPCs). Posts and comments
 * take seconds to page through, so they come from memory (stale-while-revalidate, see server/memo.ts).
 * The CDN keeps the response for 5 minutes, then serves it stale for up to a day while it refreshes.
 *
 * On a cold instance, posts and comments are waited for at most 2.5 s (a full load takes ~5 s). The answer
 * then has `complete: false`, isn't cached, and the loads go on in the background; the page asks again.
 */

import { groupCommunities, parseSubscriptions, type Contribution } from "../src/lib/communityActivity.js";
import { OWNER, rpc, errorMessage } from "./rpc.js";
import { loadArchive, utc } from "./archive.js";
import { waitUntil } from "@vercel/functions";
import { swrMemo } from "./memo.js";

/** bridge.get_account_posts rejects limits above 100 */
const PAGE = 100;
/** Same cap as the browser: 2,000 comments */
const COMMENT_PAGES = 20;

interface BridgeComment {
  author: string;
  permlink: string;
  created: string;
  community?: string;
  community_title?: string;
}

/** Where and when the owner commented, newest first */
async function loadComments(): Promise<Contribution[]> {
  const all: Contribution[] = [];
  let start: BridgeComment | null = null;
  for (let i = 0; i < COMMENT_PAGES; i++) {
    const params: Record<string, unknown> = { sort: "comments", account: OWNER, limit: PAGE };
    if (start) Object.assign(params, { start_author: start.author, start_permlink: start.permlink });
    const page = await rpc<BridgeComment[]>("bridge.get_account_posts", params);
    const fresh = start ? page.filter((c) => !(c.author === start!.author && c.permlink === start!.permlink)) : page;
    for (const c of fresh) {
      all.push({ community: c.community || null, communityTitle: c.community_title || null, createdAt: utc(c.created) });
    }
    if (page.length < PAGE || !fresh.length) break;
    start = page[page.length - 1];
  }
  return all;
}

const comments = swrMemo(loadComments, 10 * 60 * 1000, 24 * 60 * 60 * 1000);

/** How long a cold load of posts and comments is waited for */
const COLD_WAIT = 2500;

/** `load`'s result, or null if it fails or takes longer than COLD_WAIT (it keeps running in the background) */
function within<T>(load: Promise<T>): Promise<T | null> {
  const settled = load.catch(() => null);
  waitUntil(settled);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), COLD_WAIT)));
  return Promise.race([settled, timeout]).finally(() => clearTimeout(timer));
}

/** The account fields src/services/steem.accounts.ts parses the profile from */
const ACCOUNT_FIELDS = ["name", "reputation", "posting_json_metadata", "json_metadata", "created", "post_count"] as const;

export async function aboutHandler(): Promise<Response> {
  try {
    const [accounts, followCount, subs, posts, ownComments] = await Promise.all([
      rpc<Record<string, unknown>[]>("condenser_api.get_accounts", [[OWNER]]),
      rpc<{ follower_count: number; following_count: number }>("follow_api.get_follow_count", { account: OWNER }),
      rpc<[string, string, string, string][]>("bridge.list_all_subscriptions", { account: OWNER }),
      // Without posts or comments the communities are still listed, only counted less
      within(loadArchive()),
      within(comments()),
    ]);
    const raw = accounts?.[0];
    if (!raw) throw new Error("Account not found");
    const account = Object.fromEntries(ACCOUNT_FIELDS.map((k) => [k, raw[k]]));
    const complete = !!posts && !!ownComments;

    const communities = groupCommunities(
      parseSubscriptions(subs),
      (posts ?? []).map((p) => ({ community: p.community, communityTitle: p.communityTitle, createdAt: p.created })),
      ownComments ?? [],
    );
    return Response.json(
      {
        account,
        followCount: { follower_count: followCount.follower_count, following_count: followCount.following_count },
        communities,
        complete,
      },
      {
        headers: {
          "Cache-Control": complete ? "public, max-age=60, s-maxage=300, stale-while-revalidate=86400" : "no-store",
        },
      },
    );
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
