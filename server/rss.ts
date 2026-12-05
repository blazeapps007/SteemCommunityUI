/**
 * GET /rss.xml (rewritten to /api/rss): RSS 2.0 feed of the owner's 30 latest posts (title, link,
 * date, excerpt, picture, topics) for feed readers and search engines. Cached at the CDN.
 */

import { archivePath, loadArchive, type ArchivePost } from "./archive.js";
import { errorMessage } from "./rpc.js";
import { escapeXml as x, OWNER, OWNER_NAME, SITE_DESCRIPTION, SITE_NAME, siteUrlFor, toHttps } from "./site.js";

const ITEMS = 30;

export function buildRss(siteUrl: string, posts: ArchivePost[]): string {
  const items = posts.slice(0, ITEMS).map((p) => {
    const link = `${siteUrl}${archivePath(p)}`;
    const picture = p.image ? `<p><img src="${x(toHttps(p.image))}" alt="" /></p>` : "";
    return `    <item>
      <title>${x(p.title)}</title>
      <link>${x(link)}</link>
      <guid isPermaLink="true">${x(link)}</guid>
      <pubDate>${new Date(p.created).toUTCString()}</pubDate>
      <dc:creator>${x(`${OWNER_NAME} (@${OWNER})`)}</dc:creator>
      <description>${x(`${picture}<p>${x(p.excerpt)}</p>`)}</description>
${p.tags.map((t) => `      <category>${x(t)}</category>`).join("\n")}
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${x(SITE_NAME)}</title>
    <link>${x(`${siteUrl}/`)}</link>
    <description>${x(SITE_DESCRIPTION)}</description>
    <language>en</language>
    <atom:link href="${x(`${siteUrl}/rss.xml`)}" rel="self" type="application/rss+xml" />
    <image><url>${x(`${siteUrl}/logo-192.png`)}</url><title>${x(SITE_NAME)}</title><link>${x(`${siteUrl}/`)}</link></image>
    ${posts[0] ? `<lastBuildDate>${new Date(posts[0].created).toUTCString()}</lastBuildDate>` : ""}
${items.join("\n")}
  </channel>
</rss>
`;
}

export async function rssHandler(req: Request): Promise<Response> {
  try {
    return new Response(buildRss(siteUrlFor(req), await loadArchive()), {
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, max-age=600, s-maxage=600, stale-while-revalidate=86400",
      },
    });
  } catch (err) {
    return new Response(errorMessage(err), { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "120" } });
  }
}
