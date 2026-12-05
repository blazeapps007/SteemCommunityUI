/**
 * Server-rendered pages for search engines and link-preview fetchers (see server/crawlers.ts): the same
 * content people see in the app (titles, full article text, topics, post lists, related posts) as plain
 * HTML, with the title, description, canonical URL, Open Graph / Twitter tags and schema.org JSON-LD.
 *
 *   /                      latest posts and topics
 *   /about                 the owner's profile and recent posts
 *   /p/<id>/<slug>         an owner's post (canonical URL; /p/<id> or a stale slug redirects here)
 *   /post/author/permlink  owner's posts redirect to /p/…; comments and others' posts are noindex
 *   /tag/<tag>             the owner's posts on a topic
 *   /user/<name>           noindex (other people's profiles); the owner's redirects to /about
 *   private app pages      noindex; anything else is a real 404
 *
 * GET /api/page?path=<path> renders one; the middleware rewrites crawler requests there, so the CDN
 * caches each page. If the chain can't be read the answer is a 503 (never a 404 that could drop a page
 * from the index).
 */

import { searchByChainId } from "../src/lib/chainIdSearch.js";
import { isSpamAccount } from "../src/lib/spam.js";
import { stripFooter } from "../src/lib/postFooter.js";
import { excerpt, firstImage, shortPath, shortTitle } from "../src/lib/postText.js";
import { countTags, extractTags } from "../src/lib/tags.js";
import { relatedPosts } from "../src/lib/related.js";
import { archivePath, loadArchive, utc, type ArchivePost } from "./archive.js";
import { markdownToHtml } from "./markdown.js";
import { rpc } from "./rpc.js";
import {
  escapeHtml,
  FRONTEND_URL,
  OG_IMAGE_PATH,
  OWNER,
  OWNER_NAME,
  SITE_DESCRIPTION,
  SITE_NAME,
  siteUrlFor,
  toHttps,
} from "./site.js";

// ── Chain reads ────────────────────────────────────────────────────────────

interface RawPost {
  id?: number;
  author: string;
  permlink: string;
  title: string;
  body: string;
  json_metadata: string;
  category: string;
  created: string;
  last_update: string;
  depth: number;
  root_author: string;
  root_permlink: string;
  root_title: string;
}

interface RawAccount {
  name: string;
  json_metadata?: string;
  posting_json_metadata?: string;
}

interface Profile {
  name: string;
  about: string;
  location: string;
  website: string;
  image: string;
}

async function fetchPost(author: string, permlink: string): Promise<RawPost | null> {
  const post = await rpc<RawPost>("condenser_api.get_content", [author, permlink]);
  return post?.author ? post : null;
}

async function fetchProfile(username: string): Promise<Profile | null> {
  const [raw] = (await rpc<RawAccount[]>("condenser_api.get_accounts", [[username]])) ?? [];
  if (!raw) return null;
  let profile: Record<string, string> = {};
  try {
    // posting_json_metadata is the more recent; fall back to json_metadata for missing fields
    const legacy = JSON.parse(raw.json_metadata || "{}").profile || {};
    profile = { ...legacy, ...(JSON.parse(raw.posting_json_metadata || "{}").profile || {}) };
  } catch {
    /* no profile */
  }
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  return {
    name: str(profile.name) || raw.name,
    about: str(profile.about),
    location: str(profile.location),
    website: /^https?:\/\//.test(str(profile.website)) ? str(profile.website) : "",
    image: toHttps(str(profile.profile_image)) || `https://steemitimages.com/u/${raw.name}/avatar`,
  };
}

/**
 * The archive if it's loaded (or loads) within `ms`, else null. Loading it cold reads every post (10+ s);
 * post pages don't need it (it gives related posts and a quicker id lookup), so they don't wait that long.
 */
function archiveWithin(ms: number): Promise<ArchivePost[] | null> {
  return Promise.race([
    loadArchive().catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

const shortLinkCache = new Map<number, string>();

/** /p/<chain id> → the owner's post's permlink: from the archive, else the same search the app runs */
async function permlinkForId(chainId: number, archive: ArchivePost[] | null): Promise<string | null> {
  const listed = archive?.find((p) => p.id === chainId);
  if (listed) return listed.permlink;
  const cached = shortLinkCache.get(chainId);
  if (cached) return cached;

  // The owner's posts from the chain's blog index, oldest first (the order chain ids are assigned in)
  type Entry = { author: string; permlink: string; entry_id: number };
  const own: Entry[] = [];
  let start = -1; // newest; the API rejects a limit above start + 1
  for (let i = 0; i < 50; i++) {
    const limit = start < 0 ? 500 : Math.min(500, start + 1);
    const page = await rpc<Entry[]>("condenser_api.get_blog_entries", [OWNER, start, limit]);
    own.push(...page.filter((e) => e.author === OWNER));
    const oldest = page[page.length - 1]?.entry_id ?? 0;
    if (page.length < limit || oldest <= 0) break;
    start = oldest - 1;
  }
  own.sort((a, b) => a.entry_id - b.entry_id);
  const found = await searchByChainId(
    own,
    async (e) => (await rpc<RawPost>("condenser_api.get_content", [e.author, e.permlink]))?.id ?? null,
    chainId,
  );
  if (found) shortLinkCache.set(chainId, found.permlink);
  return found?.permlink ?? null;
}

// ── HTML ───────────────────────────────────────────────────────────────────

interface Head {
  title: string;
  description: string;
  /** Path of the canonical URL, e.g. /p/123/slug */
  path: string;
  image?: string;
  /** false: noindex, follow */
  index?: boolean;
  type?: "website" | "article" | "profile";
  article?: { published: string; modified: string; tags: string[] };
  twitterCard?: "summary" | "summary_large_image";
  jsonLd?: object[];
}

interface Rendered {
  status: number;
  html?: string;
  /** For redirects: the path to go to */
  location?: string;
  index?: boolean;
}

const e = escapeHtml;
const dateFmt = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtDate = (iso: string) => dateFmt.format(new Date(iso));
const time = (iso: string) => `<time datetime="${e(iso)}">${e(fmtDate(iso))}</time>`;
/** JSON-LD inside <script>: "<" escaped so text can't close the tag */
const ldJson = (data: object) => JSON.stringify(data).replace(/</g, "\\u003c");

const STYLE = `
:root{color-scheme:light dark;--fg:#1a1d23;--muted:#5b6270;--accent:#1e5fa8;--line:#e3e6eb}
@media (prefers-color-scheme:dark){:root{--fg:#e6e8eb;--muted:#9aa3af;--accent:#6aa9ec;--line:#2a3038}}
body{margin:0 auto;max-width:46rem;padding:1.5rem 1rem 4rem;font:17px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--fg)}
a{color:var(--accent)}img{max-width:100%;height:auto}h1{line-height:1.25}
.site{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.5rem;padding-bottom:1rem;border-bottom:1px solid var(--line);margin-bottom:1.5rem}
.site a{text-decoration:none}.site nav a{margin-left:1rem}.brand{font-weight:700}
.meta,.crumbs{color:var(--muted);font-size:.9rem}.tags a{margin-right:.6rem}
.item{padding:1rem 0;border-bottom:1px solid var(--line)}.item h2,.item h3{margin:.2rem 0;font-size:1.2rem}
pre{overflow:auto}table{border-collapse:collapse}td,th{border:1px solid var(--line);padding:.3rem .5rem}
footer{margin-top:3rem;padding-top:1rem;border-top:1px solid var(--line);color:var(--muted);font-size:.9rem}`;

function page(siteUrl: string, head: Head, body: string): string {
  const url = `${siteUrl}${head.path}`;
  const image = head.image ? toHttps(head.image) : `${siteUrl}${OG_IMAGE_PATH}`;
  const fullTitle = head.path === "/" ? head.title : `${head.title} — ${SITE_NAME}`;
  const description = head.description.slice(0, 300);
  const card = head.twitterCard ?? (head.image ? "summary_large_image" : "summary");
  const article = head.article
    ? [
        `<meta property="article:published_time" content="${e(head.article.published)}" />`,
        `<meta property="article:modified_time" content="${e(head.article.modified)}" />`,
        `<meta property="article:author" content="${e(`${siteUrl}/about`)}" />`,
        ...head.article.tags.map((t) => `<meta property="article:tag" content="${e(t)}" />`),
      ].join("\n  ")
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${e(fullTitle)}</title>
  <meta name="description" content="${e(description)}" />
  <meta name="robots" content="${head.index === false ? "noindex, follow" : "index, follow, max-image-preview:large"}" />
  <link rel="canonical" href="${e(url)}" />
  <link rel="alternate" type="application/rss+xml" title="${e(SITE_NAME)}" href="${e(`${siteUrl}/rss.xml`)}" />
  <link rel="icon" type="image/png" sizes="32x32" href="/logo-32.png" />
  <link rel="apple-touch-icon" href="/logo-192.png" />
  <meta property="og:type" content="${head.type ?? "website"}" />
  <meta property="og:site_name" content="${e(SITE_NAME)}" />
  <meta property="og:locale" content="en_US" />
  <meta property="og:title" content="${e(head.title)}" />
  <meta property="og:description" content="${e(description)}" />
  <meta property="og:url" content="${e(url)}" />
  <meta property="og:image" content="${e(image)}" />
  ${article}
  <meta name="twitter:card" content="${card}" />
  <meta name="twitter:title" content="${e(head.title)}" />
  <meta name="twitter:description" content="${e(description)}" />
  <meta name="twitter:image" content="${e(image)}" />
  ${(head.jsonLd ?? []).map((d) => `<script type="application/ld+json">${ldJson(d)}</script>`).join("\n  ")}
  <style>${STYLE}</style>
</head>
<body>
<header class="site"><a class="brand" href="/">${e(SITE_NAME)}</a><nav><a href="/">Blog</a><a href="/about">About</a><a href="/rss.xml">RSS</a></nav></header>
<main>
${body}
</main>
<footer>${e(SITE_NAME)}: ${e(SITE_DESCRIPTION)} Posts are stored on the <a href="https://steem.com/" rel="noopener">Steem</a> blockchain.</footer>
</body>
</html>`;
}

function postItem(p: ArchivePost, heading: "h2" | "h3" = "h2"): string {
  const path = archivePath(p);
  return `<article class="item">
<${heading}><a href="${e(path)}">${e(p.title)}</a></${heading}>
<p class="meta">${time(p.created)}${p.communityTitle ? ` · ${e(p.communityTitle)}` : ""}${p.tags.length ? ` · ${p.tags.slice(0, 5).map((t) => `#${e(t)}`).join(" ")}` : ""}</p>
${p.excerpt ? `<p>${e(p.excerpt)}</p>` : ""}
</article>`;
}

function topicLinks(tags: { tag: string; count: number }[]): string {
  return `<p class="tags">${tags.map((t) => `<a href="/tag/${encodeURIComponent(t.tag)}">#${e(t.tag)}</a> (${t.count})`).join(" ")}</p>`;
}

function personLd(siteUrl: string, profile: Profile | null) {
  return {
    "@type": "Person",
    "@id": `${siteUrl}/about#person`,
    // The plain-text name: Steem display names are often stylised Unicode that search engines can't read
    name: OWNER_NAME,
    alternateName: [`@${OWNER}`, ...(profile?.name && profile.name !== OWNER_NAME ? [profile.name] : [])],
    url: `${siteUrl}/about`,
    ...(profile?.image ? { image: profile.image } : {}),
    ...(profile?.about ? { description: profile.about } : {}),
    sameAs: [`https://steemit.com/@${OWNER}`, ...(profile?.website ? [profile.website] : [])],
  };
}

function breadcrumbLd(siteUrl: string, items: [name: string, path: string][]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${siteUrl}${path}` })),
  };
}

// ── Pages ──────────────────────────────────────────────────────────────────

const redirect = (location: string): Rendered => ({ status: 308, location });

function notFound(siteUrl: string): Rendered {
  return {
    status: 404,
    index: false,
    html: page(
      siteUrl,
      { title: "Page not found", description: "This page doesn't exist.", path: "/404", index: false },
      `<h1>Page not found</h1><p>This page doesn't exist, or the post was removed.</p><p><a href="/">See all posts</a></p>`,
    ),
  };
}

async function homePage(siteUrl: string): Promise<Rendered> {
  const [archive, profile] = await Promise.all([loadArchive(), fetchProfile(OWNER).catch(() => null)]);
  const latest = archive.slice(0, 30);
  const topics = countTags(archive.map((p) => p.tags)).slice(0, 30);
  const description = profile?.about ? `${SITE_DESCRIPTION} ${profile.about}` : SITE_DESCRIPTION;
  return {
    status: 200,
    html: page(
      siteUrl,
      {
        title: SITE_NAME,
        description,
        path: "/",
        twitterCard: "summary_large_image",
        jsonLd: [
          {
            "@context": "https://schema.org",
            "@type": "WebSite",
            "@id": `${siteUrl}/#website`,
            name: SITE_NAME,
            url: `${siteUrl}/`,
            description: SITE_DESCRIPTION,
            inLanguage: "en",
            publisher: { "@id": `${siteUrl}/about#person` },
          },
          {
            "@context": "https://schema.org",
            "@type": "Blog",
            name: SITE_NAME,
            url: `${siteUrl}/`,
            author: personLd(siteUrl, profile),
            blogPost: latest.slice(0, 10).map((p) => ({
              "@type": "BlogPosting",
              headline: p.title.slice(0, 110),
              url: `${siteUrl}${archivePath(p)}`,
              datePublished: p.created,
              dateModified: p.updated,
              ...(p.image ? { image: toHttps(p.image) } : {}),
            })),
          },
        ],
      },
      `<h1>${e(SITE_NAME)}</h1>
<p>${e(description)} <a href="/about">About ${e(OWNER_NAME)}</a></p>
<h2>Topics</h2>
${topicLinks(topics)}
<h2>Latest posts</h2>
${latest.map((p) => postItem(p, "h3")).join("\n")}
<p>All ${archive.length} posts are listed in the <a href="/sitemap.xml">sitemap</a> and by topic.</p>`,
    ),
  };
}

async function aboutPage(siteUrl: string): Promise<Rendered> {
  const [profile, archive] = await Promise.all([fetchProfile(OWNER), loadArchive().catch(() => [] as ArchivePost[])]);
  if (!profile) throw new Error("Owner account not found");
  const topics = countTags(archive.map((p) => p.tags)).slice(0, 20);
  const description = profile.about || `${OWNER_NAME} (@${OWNER}) on the Steem blockchain.`;
  return {
    status: 200,
    html: page(
      siteUrl,
      {
        title: `About ${OWNER_NAME} (@${OWNER})`,
        description,
        path: "/about",
        image: profile.image,
        type: "profile",
        twitterCard: "summary",
        jsonLd: [
          {
            "@context": "https://schema.org",
            "@type": "ProfilePage",
            url: `${siteUrl}/about`,
            mainEntity: personLd(siteUrl, profile),
          },
          breadcrumbLd(siteUrl, [["Home", "/"], ["About", "/about"]]),
        ],
      },
      `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › About</nav>
<h1>${e(OWNER_NAME)} <span class="meta">@${e(OWNER)}</span></h1>
<img src="${e(profile.image)}" alt="${e(OWNER_NAME)}" width="96" height="96" style="border-radius:50%" />
${profile.about ? `<p>${e(profile.about)}</p>` : ""}
<p class="meta">${[
        profile.location && e(profile.location),
        profile.website && `<a href="${e(profile.website)}" rel="me noopener">${e(profile.website.replace(/^https?:\/\//, ""))}</a>`,
        `<a href="${e(`${FRONTEND_URL}/${OWNER}`)}" rel="me noopener">@${e(OWNER)} on Steem</a>`,
        `${archive.length} posts`,
      ]
        .filter(Boolean)
        .join(" · ")}</p>
${topics.length ? `<h2>I write about</h2>\n${topicLinks(topics)}` : ""}
${archive.length ? `<h2>Recent posts</h2>\n${archive.slice(0, 10).map((p) => postItem(p, "h3")).join("\n")}` : ""}`,
    ),
  };
}

async function tagPage(siteUrl: string, tag: string): Promise<Rendered> {
  const archive = await loadArchive();
  const posts = archive.filter((p) => p.tags.includes(tag));
  if (!posts.length) return notFound(siteUrl);
  const path = `/tag/${encodeURIComponent(tag)}`;
  const description = `${posts.length} post${posts.length === 1 ? "" : "s"} about #${tag} by @${OWNER} on ${SITE_NAME}.`;
  return {
    status: 200,
    html: page(
      siteUrl,
      {
        title: `#${tag}`,
        description,
        path,
        jsonLd: [
          {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: `#${tag} — ${SITE_NAME}`,
            url: `${siteUrl}${path}`,
            description,
            hasPart: posts.slice(0, 20).map((p) => ({ "@type": "BlogPosting", headline: p.title.slice(0, 110), url: `${siteUrl}${archivePath(p)}` })),
          },
          breadcrumbLd(siteUrl, [["Home", "/"], [`#${tag}`, path]]),
        ],
      },
      `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › #${e(tag)}</nav>
<h1>#${e(tag)}</h1>
<p>${e(description)}</p>
${posts.map((p) => postItem(p)).join("\n")}`,
    ),
  };
}

/** A post or comment. `canonicalPath` is set for the owner's posts (indexed); others are noindex. */
async function postPage(siteUrl: string, raw: RawPost, canonicalPath: string | null): Promise<Rendered> {
  let meta: { tags?: unknown; image?: unknown } = {};
  try {
    meta = JSON.parse(raw.json_metadata || "{}");
  } catch {
    /* none */
  }
  const body = stripFooter(raw.body || "");
  const isComment = raw.depth > 0;
  const title = isComment ? `RE: ${raw.root_title}` : raw.title?.trim() || shortTitle(body);
  const tags = extractTags(meta);
  const image = firstImage(body, meta);
  const created = utc(raw.created);
  const modified = utc(raw.last_update || raw.created);
  const path = canonicalPath ?? `/post/${raw.author}/${raw.permlink}`;
  const index = !!canonicalPath;
  const archive = index ? await archiveWithin(3000) : null;
  const related = archive ? relatedPosts<ArchivePost>(archive, { permlink: raw.permlink, tags }, 5) : [];
  const authorName = raw.author === OWNER ? OWNER_NAME : raw.author;
  const authorLink = raw.author === OWNER ? "/about" : `/user/${raw.author}`;
  const html = await markdownToHtml(body);
  const updatedNote = Date.parse(modified) - Date.parse(created) > 86400000 ? ` · Updated ${time(modified)}` : "";
  const crumbs: [string, string][] = [["Home", "/"], ...(tags[0] ? [[`#${tags[0]}`, `/tag/${tags[0]}`] as [string, string]] : []), [title, path]];

  return {
    status: 200,
    index,
    html: page(
      siteUrl,
      {
        title,
        description: excerpt(body, 160) || title,
        path,
        image: image ?? undefined,
        index,
        type: "article",
        article: { published: created, modified, tags },
        jsonLd: index
          ? [
              {
                "@context": "https://schema.org",
                "@type": "BlogPosting",
                headline: title.slice(0, 110),
                description: excerpt(body, 160),
                url: `${siteUrl}${path}`,
                mainEntityOfPage: { "@type": "WebPage", "@id": `${siteUrl}${path}` },
                datePublished: created,
                dateModified: modified,
                ...(image ? { image: [toHttps(image)] } : {}),
                author: { "@type": "Person", "@id": `${siteUrl}/about#person`, name: OWNER_NAME, url: `${siteUrl}/about` },
                publisher: { "@type": "Person", "@id": `${siteUrl}/about#person`, name: OWNER_NAME, url: `${siteUrl}/about` },
                keywords: tags.join(", "),
                wordCount: body.split(/\s+/).filter(Boolean).length,
                inLanguage: "en",
              },
              breadcrumbLd(siteUrl, crumbs),
            ]
          : [],
      },
      `<nav class="crumbs" aria-label="Breadcrumb">${crumbs
        .slice(0, -1)
        .map(([name, p]) => `<a href="${e(p)}">${e(name)}</a>`)
        .join(" › ")} › ${e(title)}</nav>
<article>
<h1>${e(title)}</h1>
<p class="meta">By <a href="${e(authorLink)}" rel="author">${e(authorName)}</a> · ${time(created)}${updatedNote}</p>
${isComment ? `<p>A reply on <a href="/post/${e(raw.root_author)}/${e(raw.root_permlink)}">${e(raw.root_title)}</a>.</p>` : ""}
${html}
${tags.length ? `<p class="tags">Topics: ${tags.map((t) => `<a href="/tag/${encodeURIComponent(t)}" rel="tag">#${e(t)}</a>`).join(" ")}</p>` : ""}
</article>
${related.length ? `<section><h2>Related posts</h2>\n${related.map((p) => postItem(p, "h3")).join("\n")}</section>` : ""}
<p><a href="/">← All posts</a></p>`,
    ),
  };
}

function privatePage(siteUrl: string, path: string): Rendered {
  return {
    status: 200,
    index: false,
    html: page(siteUrl, { title: SITE_NAME, description: SITE_DESCRIPTION, path, index: false }, `<h1>${e(SITE_NAME)}</h1><p><a href="/">See all posts</a></p>`),
  };
}

async function userPage(siteUrl: string, username: string): Promise<Rendered> {
  if (username === OWNER) return redirect("/about");
  const profile = await fetchProfile(username);
  if (!profile) return notFound(siteUrl);
  return {
    status: 200,
    index: false,
    html: page(
      siteUrl,
      {
        title: `${profile.name} (@${username})`,
        description: profile.about || `@${username} on the Steem blockchain.`,
        path: `/user/${username}`,
        image: profile.image,
        index: false,
        type: "profile",
        twitterCard: "summary",
      },
      `<h1>${e(profile.name)} <span class="meta">@${e(username)}</span></h1>${profile.about ? `<p>${e(profile.about)}</p>` : ""}
<p><a href="${e(`${FRONTEND_URL}/${username}`)}" rel="noopener">@${e(username)} on Steem</a></p>`,
    ),
  };
}

const PRIVATE = /^\/(login|settings|write|saved|notifications)$/;

export async function renderPath(rawPath: string, siteUrl: string): Promise<Rendered> {
  let path: string;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return notFound(siteUrl);
  }
  if (path.length > 1 && path.endsWith("/")) return redirect(rawPath.replace(/\/+$/, ""));

  if (path === "/") return homePage(siteUrl);
  if (path === "/about") return aboutPage(siteUrl);
  if (/^\/community(\/|$)/.test(path)) return redirect("/about");
  if (PRIVATE.test(path)) return privatePage(siteUrl, path);

  const tag = path.match(/^\/tag\/([^/]+)$/);
  if (tag) {
    const wanted = tag[1].toLowerCase();
    return wanted !== tag[1] ? redirect(`/tag/${encodeURIComponent(wanted)}`) : tagPage(siteUrl, wanted);
  }

  const user = path.match(/^\/user\/([a-z0-9.-]{3,16})$/);
  if (user) return userPage(siteUrl, user[1]);

  const short = path.match(/^\/p\/(\d+)(?:\/([^/]*))?$/);
  if (short) {
    const archive = await archiveWithin(3000);
    const permlink = await permlinkForId(Number(short[1]), archive);
    const raw = permlink ? await fetchPost(OWNER, permlink) : null;
    if (!raw || raw.depth > 0) return notFound(siteUrl);
    const canonical = shortPath(Number(short[1]), raw.title?.trim() || shortTitle(stripFooter(raw.body || "")));
    return path === canonical ? postPage(siteUrl, raw, canonical) : redirect(canonical);
  }

  const long = path.match(/^\/post\/([a-z0-9.-]{3,16})\/([a-z0-9-]{1,256})$/);
  if (long) {
    const [, author, permlink] = long;
    if (isSpamAccount(author)) return notFound(siteUrl);
    const raw = await fetchPost(author, permlink);
    if (!raw) return notFound(siteUrl);
    if (author === OWNER && raw.depth === 0 && raw.id) {
      return redirect(shortPath(raw.id, raw.title?.trim() || shortTitle(stripFooter(raw.body || ""))));
    }
    return postPage(siteUrl, raw, null);
  }

  return notFound(siteUrl);
}

const CACHE: Record<number, string> = {
  200: "public, max-age=0, s-maxage=600, stale-while-revalidate=86400",
  308: "public, max-age=3600, s-maxage=86400",
  404: "public, max-age=0, s-maxage=300",
};

/** GET /api/page?path=/p/123/slug (or any page URL, rendered for its own path) */
export async function pageHandler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname === "/api/page" ? url.searchParams.get("path") || "/" : url.pathname;
  const siteUrl = siteUrlFor(req);
  try {
    if (!path.startsWith("/") || path.startsWith("//")) throw new RangeError("bad path");
    const r = await renderPath(path, siteUrl);
    const headers: Record<string, string> = { "Cache-Control": CACHE[r.status] ?? "no-store" };
    if (r.location) headers.Location = `${siteUrl}${r.location}`;
    if (r.html) headers["Content-Type"] = "text/html; charset=utf-8";
    if (r.index === false) headers["X-Robots-Tag"] = "noindex, follow";
    return new Response(r.html ?? null, { status: r.status, headers });
  } catch (err) {
    if (err instanceof RangeError) return new Response("Bad path", { status: 400 });
    // The chain couldn't be read: ask crawlers to come back rather than report a missing page
    return new Response(`<!doctype html><title>${e(SITE_NAME)}</title><p>Temporarily unavailable. Please try again shortly.</p>`, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "120" },
    });
  }
}
