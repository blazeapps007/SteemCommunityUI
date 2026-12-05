/**
 * GET /sitemap.xml (rewritten to /api/sitemap): the home page, About, every one of the owner's posts at
 * its canonical /p/<id>/<slug> URL with its last edit and picture, and every topic page. Resteems,
 * comments and other people's pages aren't listed. Cached at the CDN like the archive it's built from.
 */

import { countTags } from "../src/lib/tags.js";
import { archivePath, loadArchive, type ArchivePost } from "./archive.js";
import { errorMessage } from "./rpc.js";
import { escapeXml as x, siteUrlFor, toHttps } from "./site.js";

function urlEntry(loc: string, lastmod?: string, image?: string | null): string {
  return `  <url>
    <loc>${x(loc)}</loc>${lastmod ? `\n    <lastmod>${x(lastmod)}</lastmod>` : ""}${
      image ? `\n    <image:image><image:loc>${x(toHttps(image))}</image:loc></image:image>` : ""
    }
  </url>`;
}

export function buildSitemap(siteUrl: string, posts: ArchivePost[]): string {
  const newest = posts.reduce((m, p) => (p.updated > m ? p.updated : m), posts[0]?.updated ?? "");
  const latestByTag = new Map<string, string>();
  for (const p of posts) for (const t of p.tags) if ((latestByTag.get(t) ?? "") < p.updated) latestByTag.set(t, p.updated);
  const entries = [
    urlEntry(`${siteUrl}/`, newest || undefined),
    urlEntry(`${siteUrl}/about`, newest || undefined),
    ...posts.filter((p) => p.id).map((p) => urlEntry(`${siteUrl}${archivePath(p)}`, p.updated, p.image)),
    ...countTags(posts.map((p) => p.tags)).map(({ tag }) =>
      urlEntry(`${siteUrl}/tag/${encodeURIComponent(tag)}`, latestByTag.get(tag)),
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entries.join("\n")}
</urlset>
`;
}

export async function sitemapHandler(req: Request): Promise<Response> {
  try {
    return new Response(buildSitemap(siteUrlFor(req), await loadArchive()), {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=600, s-maxage=600, stale-while-revalidate=86400",
      },
    });
  } catch (err) {
    return new Response(errorMessage(err), { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "120" } });
  }
}
