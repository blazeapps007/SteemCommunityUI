/**
 * Makes Steem bodies render the way Steemit's renderer shows them. Shared by the app (SteemMarkdown) and
 * the crawler pages (server/markdown.ts).
 *
 * 1. Steem posts often wrap markdown in HTML, e.g. `<center>![img](url)</center>` on one line.
 *    CommonMark treats such a line as a raw HTML block and leaves the markdown inside it unparsed, so the
 *    `![img](url)` would show as text. Putting the block tags on their own lines (with blank lines around
 *    the content) lets the markdown parse, while the raw-HTML pass still nests it inside the tag.
 * 2. A bare image URL (no `![](…)` around it), e.g. `<center>https://cdn.steemitimages.com/…/image.png`,
 *    is shown by Steemit as the picture itself; markdown would only link it. It becomes `![](url)`. URLs
 *    that are already a link or image target, an HTML attribute, link text or inline code are left alone.
 *
 * Fenced code blocks and inline code are left untouched.
 */
const BLOCK_TAGS = 'center|div';
const OPEN_TAG = new RegExp(`(<(?:${BLOCK_TAGS})\\b[^>]*>)`, 'gi');
const CLOSE_TAG = new RegExp(`(</(?:${BLOCK_TAGS})\\s*>)`, 'gi');

/**
 * An image URL standing on its own: not right after `(`, `[`, `<`, a quote, `=` or `/` (markdown link
 * targets, link text, autolinks, HTML attributes), ending in an image extension (optionally with a query)
 * and followed by the end, a space, a tag or closing bracket, or sentence punctuation before one of those.
 */
const BARE_IMAGE_URL =
  /(?<![([<"'=/\w])https?:\/\/[^\s<>"'()[\]]+?\.(?:png|jpe?g|gif|webp)(?:\?[^\s<>"'()[\]]*)?(?=$|[\s<>)\]]|[.,;:!?](?:$|[\s<>)\]]))/i;

/** An inline code span (kept verbatim) or a bare image URL (made an image) */
const CODE_OR_IMAGE = new RegExp(`(\`+)[\\s\\S]*?\\1|${BARE_IMAGE_URL.source}`, 'gi');

function bareImagesToMarkdown(text: string): string {
  return text.replace(CODE_OR_IMAGE, (match, ticks?: string) => (ticks ? match : `![](${match})`));
}

export function normalizeSteemMarkdown(body: string): string {
  if (!body) return body;
  // Odd-indexed parts are fenced code blocks (``` or ~~~), kept verbatim
  return body
    .split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$)/m)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : bareImagesToMarkdown(part).replace(OPEN_TAG, '$1\n\n').replace(CLOSE_TAG, '\n\n$1'),
    )
    .join('');
}
