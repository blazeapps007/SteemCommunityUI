/**
 * GET /api/post-ids?permlinks=a,b,c: chain ids (condenser `id`, used in /p/<id> short links) of the
 * site owner's posts, as { ids: { [permlink]: id } }; unknown permlinks are left out. Up to 50 per call.
 *
 * Feed listings from bridge don't carry chain ids, and the batch lookup (database_api.find_comments)
 * returns whole posts, so it runs here and only the ids go to the browser. Ids never change, so a
 * fully answered request is cached at the CDN for a year.
 */

import { OWNER, rpc, errorMessage } from "./rpc.js";

const MAX = 50;
const PERMLINK = /^[a-z0-9-]{1,256}$/;

interface FoundComment {
  id: number;
  author: string;
  permlink: string;
}

export async function postIdsHandler(req: Request): Promise<Response> {
  const permlinks = [...new Set((new URL(req.url).searchParams.get("permlinks") || "").split(",").filter(Boolean))];
  if (!permlinks.length || permlinks.length > MAX || !permlinks.every((p) => PERMLINK.test(p))) {
    return Response.json({ error: `Pass 1–${MAX} comma-separated permlinks` }, { status: 400 });
  }

  try {
    const res = await rpc<{ comments: FoundComment[] }>("database_api.find_comments", {
      comments: permlinks.map((p) => [OWNER, p]),
    });
    const ids: Record<string, number> = {};
    for (const c of res?.comments ?? []) if (c.author === OWNER && c.id) ids[c.permlink] = c.id;
    const complete = Object.keys(ids).length === permlinks.length;
    return Response.json(
      { ids },
      {
        headers: {
          "Cache-Control": complete
            ? "public, max-age=86400, s-maxage=31536000, immutable"
            : "public, max-age=60, s-maxage=60",
        },
      },
    );
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
