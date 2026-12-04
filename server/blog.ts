/**
 * GET /api/blog?start=<entry_id>&limit=<n>: one page of the site owner's blog (own posts and resteems,
 * newest first) as bridge posts, from the chain's complete blog index. See src/lib/blogIndex.ts.
 * Only the owner's blog is served. Responses are cached at the CDN for a minute.
 */

import { fetchBlogIndexPage } from "../src/lib/blogIndex.js";
import { OWNER, rpc, errorMessage } from "./rpc.js";

const MAX_LIMIT = 50;

export async function blogHandler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const startParam = url.searchParams.get("start");
  const start = startParam != null && /^\d+$/.test(startParam) ? Number(startParam) : null;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(url.searchParams.get("limit")) || 20));

  try {
    const page = await fetchBlogIndexPage(rpc, OWNER, start, limit);
    return Response.json(page, {
      headers: { "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=600" },
    });
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
