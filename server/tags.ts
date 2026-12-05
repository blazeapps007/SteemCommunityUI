/**
 * GET /api/tags: every topic tag on the site owner's own posts with its post count, most used first,
 * as { tags: [{ tag, count }], posts }. Resteems don't count.
 *
 * Counting needs every post (server/archive.ts, a few MB from the chain), so it runs here and the CDN
 * keeps the small result: fresh for 10 minutes, then served stale while it refreshes in the background.
 */

import { countTags } from "../src/lib/tags.js";
import { errorMessage } from "./rpc.js";
import { loadArchive } from "./archive.js";

export async function tagsHandler(): Promise<Response> {
  try {
    const posts = await loadArchive();
    return Response.json(
      { tags: countTags(posts.map((p) => p.tags)), posts: posts.length },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=86400" } },
    );
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
