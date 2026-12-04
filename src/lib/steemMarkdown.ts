/**
 * Steem posts often wrap markdown in HTML, e.g. `<center>![img](url)</center>` on one line.
 * CommonMark treats such a line as a raw HTML block and leaves the markdown inside it
 * unparsed, so the `![img](url)` would show as text. Putting the block tags on their own
 * lines (with blank lines around the content) lets the markdown parse, while the raw-HTML
 * pass still nests it inside the tag — the same result Steemit's renderer gives.
 * Fenced code blocks are left untouched.
 */
const BLOCK_TAGS = 'center|div';
const OPEN_TAG = new RegExp(`(<(?:${BLOCK_TAGS})\\b[^>]*>)`, 'gi');
const CLOSE_TAG = new RegExp(`(</(?:${BLOCK_TAGS})\\s*>)`, 'gi');

export function normalizeSteemMarkdown(body: string): string {
  if (!body) return body;
  // Odd-indexed parts are fenced code blocks (``` or ~~~), kept verbatim
  return body
    .split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$)/m)
    .map((part, i) =>
      i % 2 === 1 ? part : part.replace(OPEN_TAG, '$1\n\n').replace(CLOSE_TAG, '\n\n$1'),
    )
    .join('');
}
