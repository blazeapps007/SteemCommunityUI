/**
 * GET /api/blog?start=<entry_id>&limit=<n>: one page of the site owner's blog (own posts and resteems,
 * newest first) as bridge posts, from the chain's complete blog index. See src/lib/blogIndex.ts.
 * Only the owner's blog is served. Responses are cached at the CDN for a minute.
 */

import { fetchBlogIndexPage, type Rpc } from "../src/lib/blogIndex.js";

const OWNER = (process.env.VITE_OWNER_ACCOUNT || "blaze.apps").trim().toLowerCase();
const RPC_NODES = (process.env.VITE_STEEM_RPC_NODES || "https://api.steemit.com")
  .split(",")
  .map((n) => n.trim())
  .filter(Boolean);
const TIMEOUT = Number(process.env.VITE_STEEM_RPC_TIMEOUT) || 8000;
const MAX_LIMIT = 50;

/** Every node at once; the first success wins */
const rpc: Rpc = <T>(method: string, params: unknown) =>
  Promise.any(
    RPC_NODES.map(async (node) => {
      const res = await fetch(node, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || "RPC error");
      return json.result as T;
    }),
  );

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
    const message = err instanceof AggregateError ? "All Steem RPC nodes failed" : err instanceof Error ? err.message : "Failed";
    return Response.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
