import { siteConfig } from '@/config/site';

// Footer written by the previous community build of this app — still stripped when read back
const LEGACY_MARKER = '\n\n---\n> *This content was created on [#WoX](';

// Unique marker — everything from here to the end is stripped when reading back
const FOOTER_MARKER = '\n\n---\n> *Posted from ';

/**
 * Attribution footer appended to posts published from this site, linking back to it.
 * Empty when VITE_SITE_URL isn't configured (no point linking to nowhere).
 */
export function getPostFooter(): string {
  if (!siteConfig.siteUrl) return '';
  return `${FOOTER_MARKER}[${siteConfig.name}](${siteConfig.siteUrl})*`;
}

/** Appends the attribution footer to a post body. */
export function withFooter(body: string): string {
  return body.trimEnd() + getPostFooter();
}

/**
 * Strips this site's attribution footer (current or legacy) from a body read back from Steem.
 * Safe to call on any body — no-op if no footer is present.
 */
export function stripFooter(body: string): string {
  for (const marker of [FOOTER_MARKER, LEGACY_MARKER]) {
    const idx = body.lastIndexOf(marker);
    if (idx !== -1) return body.slice(0, idx).trimEnd();
  }
  return body;
}
