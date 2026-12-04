/**
 * Accounts treated as spam. Their comments (and the replies under them) and their posts are
 * hidden everywhere on this site, even though they remain on the chain. Add accounts here.
 *
 * Dependency-free: `server/og.ts` imports it too, so crawlers get no preview for their content.
 */
export const SPAM_ACCOUNTS: readonly string[] = [
  'italygame',
  'steem-seven',
  'jswit',
];

const spam = new Set(SPAM_ACCOUNTS.map((a) => a.toLowerCase()));

/** True when `account` (with or without a leading @) is on the spam list. */
export function isSpamAccount(account?: string | null): boolean {
  return !!account && spam.has(account.replace(/^@/, '').toLowerCase());
}
