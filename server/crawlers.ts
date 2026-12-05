/**
 * Which requests get the server-rendered pages (server/pages.ts) instead of the app: search engines and
 * link-preview fetchers, on page routes. Kept free of other imports so the middleware stays small.
 */

// Search engines (Google, Bing, DuckDuckGo, Yandex, Baidu, Apple, …) and link-preview fetchers (Discord,
// X/Twitter, Facebook/Messenger/iMessage, WhatsApp, Telegram, Slack, LinkedIn, Bluesky, Mastodon, Reddit,
// Teams/Skype, …), plus a generic bot|crawler|spider catch-all
const BOT_AGENTS =
  /discordbot|twitterbot|facebookexternalhit|facebot|whatsapp|telegrambot|linkedinbot|slackbot|slack-imgproxy|bluesky|cardyb|mastodon|redditbot|skypeuripreview|microsoftpreview|iframely|embedly|pinterest|vkshare|viber|kakaotalk|snapchat|applebot|googlebot|googleother|google-inspectiontool|storebot-google|bingbot|bingpreview|msnbot|duckduckbot|duckassistbot|yandex|baiduspider|petalbot|seznambot|qwantify|ecosia|quora|outbrain|rogerbot|W3C_Validator|ia_archiver|semrushbot|ahrefsbot|\bbot\b|crawler|spider/i;

/** A crawler, or a request with ?_og=1 (to look at the crawler page in a browser) */
export function isCrawler(req: Request): boolean {
  return BOT_AGENTS.test(req.headers.get("user-agent") || "") || new URL(req.url).searchParams.get("_og") === "1";
}

/** A route of the app, as opposed to a file (robots.txt, images, scripts), the API or /_vercel/image */
export function isPagePath(pathname: string): boolean {
  if (/^\/(api|assets|_vercel)\//.test(pathname) || pathname.startsWith("/@")) return false;
  // Usernames contain dots (/user/blaze.apps, /post/blaze.apps/…)
  if (/^\/(post|user)\//.test(pathname)) return true;
  return !/\.[a-z0-9]{2,5}$/i.test(pathname);
}
