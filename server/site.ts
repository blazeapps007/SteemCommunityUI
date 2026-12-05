/** Site settings for server code, from the same VITE_* variables the app reads (see src/config/site.ts). */

import { OWNER } from "./rpc.js";

export { OWNER };
export const SITE_NAME = process.env.VITE_SITE_NAME || "Blaze Blogs";
export const OWNER_NAME = process.env.VITE_OWNER_NAME || "Blaze Apps";
export const SITE_DESCRIPTION =
  process.env.VITE_SITE_DESCRIPTION || `The personal blog of @${OWNER} on the Steem blockchain.`;
/** Where profile links open (a Steem front end) */
export const FRONTEND_URL = (process.env.VITE_STEEM_FRONTEND_URL || "https://blazedit.xyz").replace(/\/$/, "");
/** Link-preview image for the site (1200×630, in public/) */
export const OG_IMAGE_PATH = "/og-image.jpg";

const SITE_URL = (process.env.VITE_SITE_URL || process.env.SITE_URL || "").replace(/\/$/, "");

/** The site's address: VITE_SITE_URL, else the request's own origin */
export function siteUrlFor(req: Request): string {
  return SITE_URL || new URL(req.url).origin;
}

export function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Same escaping, for XML (sitemap, RSS) */
export const escapeXml = escapeHtml;

/** Chain image URLs are sometimes http:// */
export function toHttps(url: string): string {
  return url ? url.replace(/^http:\/\//i, "https://") : url;
}
