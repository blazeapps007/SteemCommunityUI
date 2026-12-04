/**
 * Link previews for crawlers: on /, /about, /post/* and /user/*, bots get a tiny HTML page with
 * OG/Twitter meta tags built from chain data. Returns null for normal visitors (serve the SPA).
 * Used by middleware.ts on Vercel and by the dev-server plugin in vite.config.ts.
 */

const BOT_AGENTS =
  /twitterbot|facebookexternalhit|facebot|whatsapp|telegrambot|telegram|linkedinbot|discordbot|slackbot|applebot|googlebot|bingbot|pinterest|embedly|rogerbot|quora|outbrain|W3C_Validator|ia_archiver|semrushbot|ahrefsbot/i;

const RPC_NODES = (process.env.VITE_STEEM_RPC_NODES || "https://api.steemit.com")
  .split(",")
  .map((n) => n.trim())
  .filter(Boolean);

const SITE_NAME = process.env.VITE_SITE_NAME || "Blaze Blogs";
// Falls back to the request origin when unset (see `siteUrl` in the handler)
const SITE_URL = (process.env.VITE_SITE_URL || process.env.SITE_URL || "").replace(/\/$/, "");
const OWNER = (process.env.VITE_OWNER_ACCOUNT || "blaze.apps").toLowerCase();
const SITE_DESCRIPTION = `The personal blog of @${OWNER} on the Steem blockchain.`;
// Site logo, served from public/ — made absolute per request in the handler
const LOGO_PATH = "/logo.png";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function stripMarkdown(text: string): string {
  return text
    .replace(/!\[.*?\]\(.*?\)/g, "")
    .replace(/\[([^\]]*)\]\(.*?\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[#*_~`>|\\-]{1,3}/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function toHttps(url: string): string {
  return url ? url.replace(/^http:\/\//i, "https://") : url;
}

/** Race all RPC nodes — first successful response wins */
async function rpcRace<T>(method: string, params: unknown): Promise<T | null> {
  try {
    return await Promise.any(
      RPC_NODES.map(async (node) => {
        const res = await fetch(node, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }),
          signal: AbortSignal.timeout(6000),
        });
        const json = await res.json();
        if (json.error || !json.result) throw new Error("no result");
        return json.result as T;
      })
    );
  } catch {
    return null;
  }
}

interface RawPost {
  title: string;
  body: string;
  json_metadata: string;
}

interface RawAccount {
  name: string;
  json_metadata?: string;
  posting_json_metadata?: string;
}

async function fetchPost(author: string, permlink: string) {
  const result = await rpcRace<RawPost>("condenser_api.get_content", [author, permlink]);
  return result?.title ? result : null;
}

async function fetchAccount(username: string) {
  const result = await rpcRace<RawAccount[]>("condenser_api.get_accounts", [[username]]);
  return result?.[0] || null;
}


function parseProfile(raw: RawAccount) {
  let profile: Record<string, string> = {};
  try {
    // posting_json_metadata is more up to date than json_metadata
    const posting = JSON.parse(raw.posting_json_metadata || "{}");
    profile = posting.profile || {};
    if (!profile.profile_image) {
      const legacy = JSON.parse(raw.json_metadata || "{}");
      profile = { ...legacy.profile, ...profile };
    }
  } catch { /* ignore */ }

  // Avoid steemitimages redirect URLs — crawlers don't follow them
  // Use cdn.steemitimages.com direct format instead
  const rawImage = profile.profile_image || "";
  const profileImage = rawImage
    ? toHttps(rawImage)
    : `https://steemitimages.com/u/${raw.name}/avatar`;

  return {
    name: profile.name || raw.name,
    about: profile.about || "",
    profileImage,
    coverImage: toHttps(profile.cover_image || ""),
  };
}

function buildHtml(opts: {
  title: string;
  description: string;
  image: string;
  url: string;
  twitterCreator?: string;
  twitterCard?: "summary" | "summary_large_image";
}): string {
  const { title, description, image, url, twitterCreator = "", twitterCard = "summary_large_image" } = opts;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(image)}" />
  <meta property="og:url" content="${escapeHtml(url)}" />
  <meta name="twitter:card" content="${twitterCard}" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(image)}" />
  ${twitterCreator ? `<meta name="twitter:creator" content="@${escapeHtml(twitterCreator)}" />` : ""}
  <meta http-equiv="refresh" content="0;url=${escapeHtml(url)}" />
</head>
<body><p><a href="${escapeHtml(url)}">${escapeHtml(title)}</a></p></body>
</html>`;
}

export async function ogResponse(req: Request): Promise<Response | null> {
  const ua = req.headers.get("user-agent") || "";
  const url = new URL(req.url);

  // Allow ?_og=1 to test without a real crawler UA
  const isBot = BOT_AGENTS.test(ua) || url.searchParams.get("_og") === "1";
  if (!isBot) return null;

  const { pathname } = url;
  const siteUrl = SITE_URL || url.origin;
  const logoImage = `${siteUrl}${LOGO_PATH}`;

  // ── /post/author/permlink ──────────────────────────────────────
  const postMatch = pathname.match(/^\/post\/([^/]+)\/(.+)$/);
  if (postMatch) {
    const [, author, permlink] = postMatch;
    const postUrl = `${siteUrl}/post/${author}/${permlink}`;
    const post = await fetchPost(author, permlink);

    if (!post) {
      return new Response(
        buildHtml({ title: SITE_NAME, description: SITE_DESCRIPTION, image: logoImage, url: postUrl }),
        { headers: { "Content-Type": "text/html;charset=utf-8" } }
      );
    }

    let image = logoImage;
    try {
      const meta = JSON.parse(post.json_metadata || "{}");
      if (meta.image?.[0]) image = toHttps(meta.image[0]);
    } catch { /* ignore */ }

    return new Response(
      buildHtml({
        title: post.title,
        description: stripMarkdown(post.body || "").slice(0, 200),
        image,
        url: postUrl,
        twitterCreator: author,
        twitterCard: "summary_large_image",
      }),
      { headers: { "Content-Type": "text/html;charset=utf-8" } }
    );
  }

  // ── /user/username ─────────────────────────────────────────────
  const userMatch = pathname.match(/^\/user\/([^/]+)\/?$/);
  if (userMatch) {
    const [, username] = userMatch;
    const profileUrl = `${siteUrl}/user/${username}`;
    const raw = await fetchAccount(username);

    if (!raw) {
      return new Response(
        buildHtml({ title: SITE_NAME, description: SITE_DESCRIPTION, image: logoImage, url: profileUrl }),
        { headers: { "Content-Type": "text/html;charset=utf-8" } }
      );
    }

    const profile = parseProfile(raw);
    const image = profile.profileImage || profile.coverImage || logoImage;
    const description = profile.about
      ? profile.about.slice(0, 200)
      : `View @${username}'s profile on ${SITE_NAME}.`;

    return new Response(
      buildHtml({
        title: `${profile.name} (@${username}) — ${SITE_NAME}`,
        description,
        image,
        url: profileUrl,
        twitterCreator: username,
        twitterCard: "summary",
      }),
      { headers: { "Content-Type": "text/html;charset=utf-8" } }
    );
  }

  // ── / (the site, with its logo) and /about (the owner's profile) ──
  if (pathname === "/" || pathname === "/about" || pathname === "/about/") {
    const isHome = pathname === "/";
    const pageUrl = isHome ? siteUrl : `${siteUrl}/about`;
    const raw = await fetchAccount(OWNER);
    const profile = raw ? parseProfile(raw) : null;

    return new Response(
      buildHtml({
        title: !isHome && profile ? `${profile.name} (@${OWNER})` : SITE_NAME,
        description: (profile?.about || SITE_DESCRIPTION).slice(0, 200),
        image: isHome ? logoImage : profile?.profileImage || logoImage,
        url: pageUrl,
        twitterCreator: OWNER,
        twitterCard: "summary",
      }),
      { headers: { "Content-Type": "text/html;charset=utf-8" } }
    );
  }

  return null;
}
