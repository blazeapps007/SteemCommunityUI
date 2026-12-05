/**
 * Plain-text views of a post: excerpt, a title for untitled short-form posts, the URL slug and the
 * first image. Dependency-free: used by the app (src/services/steem.posts.ts) and by the server pages,
 * sitemap and feed (server/), so both describe a post the same way.
 */

/** The body as one line of plain text: HTML, markdown syntax, images and bare URLs removed */
export function plainText(body: string): string {
  return (body || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\[([^\]]*)\]\(.*?\)/g, '$1')
    .replace(/[#*_~`>|\\-]{1,3}/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first `max` characters of the plain text, cut at a word where possible, with "…" when cut */
export function excerpt(body: string, max = 200): string {
  const plain = plainText(body);
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return cut.slice(0, space > max * 0.6 ? space : max).replace(/[\s,.;:!?-]+$/, '') + '…';
}

/** Title for untitled short-form posts (e.g. "spark-…" microposts): the start of the text */
export function shortTitle(body: string): string {
  const text = plainText(body);
  if (!text) return 'Untitled';
  return excerpt(text, 80);
}

/**
 * The readable part of a post URL, e.g. "Quantum-Proofing STEEM!" → "quantum-proofing-steem".
 * Latin letters and digits only (accents dropped), at most `max` characters, cut at a hyphen;
 * '' when nothing usable is left (e.g. a title in another script).
 */
export function slugify(title: string, max = 60): string {
  const slug = (title || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= max) return slug;
  const cut = slug.slice(0, max);
  const dash = cut.lastIndexOf('-');
  return (dash > max / 2 ? cut.slice(0, dash) : cut).replace(/-+$/, '');
}

/** Path of one of the owner's posts by chain id: /p/<id>/<slug>, or /p/<id> when the title has no slug */
export function shortPath(chainId: number, title: string): string {
  const slug = slugify(title);
  return slug ? `/p/${chainId}/${slug}` : `/p/${chainId}`;
}

/** The post's picture: json_metadata.image[0], else the first image URL in the body */
export function firstImage(body: string, meta?: { image?: unknown } | null): string | null {
  const listed = Array.isArray(meta?.image) ? meta.image.find((u): u is string => typeof u === 'string' && /^https?:\/\//.test(u)) : null;
  if (listed) return listed;
  const m = (body || '').match(/https?:\/\/[^\s")<\]]+\.(?:jpe?g|png|gif|webp)(?:\?[^\s")<\]]*)?/i);
  return m ? m[0] : null;
}
