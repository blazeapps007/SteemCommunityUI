/**
 * Editing a published post or comment. On Steem an edit is another `comment` operation with the same
 * author and permlink. The chain's rules (steem_evaluator.cpp, comment_evaluator):
 * - parent_author and parent_permlink can't change, so a post stays in its community / category
 * - title and json_metadata are replaced whole; an empty title or json_metadata leaves the old one
 * - the body is applied as a diff-match-patch patch if it parses as one, otherwise replaced whole
 *   (this app sends the whole body)
 * - one edit per block per account; paid-out posts can still be edited
 * - beneficiaries (comment_options) are set once, before any votes, so an edit never sends them
 *
 * Dependency-free apart from the shared text helpers, so it can be unit tested.
 */

import { extractTags } from './tags';
import { firstImage } from './postText';
import { stripFooter, withFooter } from './postFooter';

/** A post or comment as stored on chain, ready to edit */
export interface EditableContent {
  author: string;
  permlink: string;
  /** '' for a top-level post */
  parentAuthor: string;
  /** A post's category: its community id (hive-123456) or first tag */
  parentPermlink: string;
  title: string;
  /** The body without this site's footer */
  body: string;
  /** This site's footer as stored ('' if none), kept when the body is edited */
  footer: string;
  /** Parsed json_metadata ({} if unreadable) */
  meta: Record<string, unknown>;
  depth: number;
}

/** The fields of condenser_api.get_content used here */
export interface RawContent {
  author: string;
  permlink: string;
  parent_author: string;
  parent_permlink: string;
  title: string;
  body: string;
  json_metadata: string | Record<string, unknown>;
  depth?: number;
}

function parseMeta(json: RawContent['json_metadata']): Record<string, unknown> {
  if (json && typeof json === 'object') return json;
  try {
    const meta = JSON.parse((json as string) || '{}');
    return meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};
  } catch {
    return {};
  }
}

export function toEditable(raw: RawContent): EditableContent {
  const body = stripFooter(raw.body || '');
  return {
    author: raw.author,
    permlink: raw.permlink,
    parentAuthor: raw.parent_author || '',
    parentPermlink: raw.parent_permlink,
    title: raw.title || '',
    body,
    footer: body.length < (raw.body || '').trimEnd().length ? raw.body.slice(body.length) : '',
    meta: parseMeta(raw.json_metadata),
    depth: raw.depth ?? (raw.parent_author ? 1 : 0),
  };
}

export const isCommunityId = (s: string) => /^hive-\d+$/.test(s);

/**
 * A top-level post's place and tags, as the editor shows them: the community it's in (null for the
 * owner's blog), its category (fixed: the community id or the first tag) and its tags (for a blog post
 * the category comes first; community ids aren't listed).
 */
export function postPlacement(c: EditableContent): { community: string | null; category: string; tags: string[] } {
  const community = isCommunityId(c.parentPermlink) ? c.parentPermlink : null;
  const tags = extractTags(c.meta as { tags?: unknown });
  const category = c.parentPermlink;
  return {
    community,
    category,
    tags: community ? tags : [category, ...tags.filter((t) => t !== category)],
  };
}

export interface EditChanges {
  /** Top-level posts only; comments keep '' */
  title?: string;
  /** Without the footer */
  body: string;
  /** Top-level posts only: the tags without the community id */
  tags?: string[];
}

export interface CommentFields {
  parentAuthor: string;
  parentPermlink: string;
  author: string;
  permlink: string;
  title: string;
  body: string;
  jsonMetadata: string;
}

/**
 * The `comment` operation that edits `original`. Parent fields stay as they are; json_metadata keeps
 * every key it had (app, canonical_url, …) with tags and the thumbnail updated; the site's footer is
 * written again (in its current form) if the original had one.
 */
export function buildEdit(
  original: EditableContent,
  changes: EditChanges,
  site: { siteName: string; siteUrl: string },
): CommentFields {
  const { author, permlink } = original;
  const text = changes.body.trimEnd();
  const body = !original.footer
    ? text
    : site.siteUrl
      ? withFooter(text, { ...site, author, permlink })
      : text + original.footer;

  const meta: Record<string, unknown> = { ...original.meta };
  const isPost = original.depth === 0;
  if (isPost && changes.tags) {
    const { community, category } = postPlacement(original);
    const tags = changes.tags.map((t) => t.toLowerCase()).filter((t) => t && !isCommunityId(t));
    // The category always leads: the community id (as condenser does) or the first tag
    meta.tags = community ? [community, ...tags] : [category, ...tags.filter((t) => t !== category)];
  }
  if (isPost) {
    const image = firstImage(text);
    if (image) meta.image = [image];
  }

  return {
    parentAuthor: original.parentAuthor,
    parentPermlink: original.parentPermlink,
    author,
    permlink,
    title: isPost ? (changes.title ?? original.title).trim() : original.title,
    body,
    jsonMetadata: JSON.stringify(meta),
  };
}
