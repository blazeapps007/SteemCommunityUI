/**
 * The note added to the end of posts and comments the owner publishes from this site: a hidden line
 * saying where the content was created, and a visible "View on <site>" link to it here. This site
 * strips the whole footer when it reads content back.
 *
 * The hidden line is a markdown link definition that nothing uses (`[//]: # (…)`), which markdown
 * renderers don't display. It is not an HTML comment: Steemit (condenser's MarkdownViewer) rewrites
 * `<!-- … -->` into visible "(html comment removed: …)" text.
 *
 * Dependency-free (callers pass the site's name and URL), so server/og.ts can strip footers too.
 */

/** Start of the current footer; everything from here to the end is the footer */
const FOOTER_MARKER = '\n\n[//]: # (This content was originally created on ';

/** Footers written by earlier versions of this app, still stripped when read back */
const LEGACY_MARKERS = [
  // Dec 2026, briefly: shown by Steemit as "(html comment removed: …)"
  '\n\n<!-- This content was originally created on ',
  '\n\n---\n> *Posted from ',
  '\n\n---\n> *This content was created on [#WoX](',
];

export interface FooterTarget {
  /** Display name, e.g. "Blaze Blogs" */
  siteName: string;
  /** e.g. https://www.blazeblogs.com; no footer when empty */
  siteUrl: string;
  author: string;
  /** Known before broadcasting, so the link can point at the content itself */
  permlink: string;
}

/** The footer for one post or comment ('' when the site URL isn't configured) */
export function contentFooter({ siteName, siteUrl, author, permlink }: FooterTarget): string {
  if (!siteUrl) return '';
  const url = siteUrl.replace(/\/$/, '');
  return `${FOOTER_MARKER}${url})\n\n---\n<sub>View on [${siteName}](${url}/post/${author}/${permlink})</sub>`;
}

/** Appends the footer to a post or comment body */
export function withFooter(body: string, target: FooterTarget): string {
  return body.trimEnd() + contentFooter(target);
}

/**
 * Strips this site's footer (current or legacy) from a body read back from Steem.
 * Safe to call on any body: a no-op when no footer is present.
 */
export function stripFooter(body: string): string {
  for (const marker of [FOOTER_MARKER, ...LEGACY_MARKERS]) {
    const idx = body.lastIndexOf(marker);
    if (idx !== -1) return body.slice(0, idx).trimEnd();
  }
  return body;
}
