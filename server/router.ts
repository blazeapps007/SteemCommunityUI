/**
 * Every server route in one Vercel Function (api/router.ts): the Hobby plan allows 12 functions per
 * deployment, Routing Middleware included. One function also means one instance shares the in-memory
 * archive and comments (server/memo.ts) across /api/tags, /api/about, the crawler pages, the sitemap and RSS.
 *
 * vercel.json rewrites /api/<name>, /sitemap.xml and /rss.xml to /api/router?route=<name or path>, and the
 * middleware sends crawlers to /api/router?route=page&path=…. The handler then sees the public URL
 * (/api/<name>?…, without `route`). The Vite dev server calls routeRequest with the public URL directly.
 */

import { aboutHandler } from "./about.js";
import { archiveHandler } from "./archive.js";
import { blogHandler } from "./blog.js";
import { indexNowHandler } from "./indexnow.js";
import { notificationsHandler } from "./notifications.js";
import { pageHandler } from "./pages.js";
import { postIdsHandler } from "./post-ids.js";
import { rssHandler } from "./rss.js";
import { sbdPriceHandler } from "./sbd-price.js";
import { sitemapHandler } from "./sitemap.js";
import { tagsHandler } from "./tags.js";

type Handler = (req: Request) => Response | Promise<Response>;

/** Public path → handler */
export const ROUTES: Record<string, Handler> = {
  "/api/about": aboutHandler,
  "/api/archive": archiveHandler,
  "/api/blog": blogHandler,
  "/api/indexnow": indexNowHandler,
  "/api/notifications": notificationsHandler,
  "/api/notifications/count": notificationsHandler,
  "/api/page": pageHandler,
  "/api/post-ids": postIdsHandler,
  "/api/sbd-price": sbdPriceHandler,
  "/api/tags": tagsHandler,
  "/sitemap.xml": sitemapHandler,
  "/rss.xml": rssHandler,
};

/** The public path a request is for: from `?route=` (after a rewrite) or its own path */
function publicPath(url: URL): string {
  const route = url.searchParams.get("route");
  if (route == null) return url.pathname.replace(/\/+$/, "") || "/";
  const name = route.replace(/^\/+|\/+$/g, "");
  return name.includes(".") ? `/${name}` : `/api/${name}`;
}

export async function routeRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = publicPath(url);
  const handler = ROUTES[path];
  if (!handler) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });

  if (url.pathname === path && !url.searchParams.has("route")) return handler(req);
  // Give the handler the public URL, as if it had its own function
  url.pathname = path;
  url.searchParams.delete("route");
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
  return handler(new Request(url, { method: req.method, headers: req.headers, body }));
}
