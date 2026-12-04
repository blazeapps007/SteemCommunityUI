/**
 * Beneficiaries: accounts that receive a share of a post's or comment's author rewards, set with a
 * comment_options operation in the same transaction as the comment.
 *
 * Chain rules (steem_operations.cpp, comment_payout_beneficiaries::validate): at least one entry,
 * fewer than 128, valid account names, each weight ≤ 100%, total ≤ 100%, and sorted by account
 * name with no duplicates. Weights are basis points (10000 = 100%).
 */

export interface Beneficiary {
  account: string;
  /** Basis points: 10000 = 100% */
  weight: number;
}

/** A row as typed into the form: percent, not basis points */
export interface BeneficiaryInput {
  account: string;
  percent: string | number;
}

/** Rows the form allows (the chain allows 127) */
export const MAX_BENEFICIARIES = 8;

const ACCOUNT = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;

/** Steem account name rules: 3–16 chars, dot-separated segments of ≥ 3 that start with a letter */
export function isValidAccountName(name: string): boolean {
  if (name.length < 3 || name.length > 16 || !ACCOUNT.test(name)) return false;
  return name.split('.').every((seg) => seg.length >= 3 && !seg.endsWith('-') && !seg.includes('--'));
}

/**
 * Turns form rows into the chain's beneficiary list, or explains what's wrong. Empty rows are ignored;
 * `@` prefixes and case are tidied; percent allows two decimals (0.01% steps).
 */
export function toBeneficiaries(
  rows: BeneficiaryInput[],
  author?: string,
): { beneficiaries: Beneficiary[]; error?: undefined } | { beneficiaries?: undefined; error: string } {
  const out: Beneficiary[] = [];
  for (const row of rows) {
    const account = row.account.trim().replace(/^@/, '').toLowerCase();
    const percentText = String(row.percent).trim();
    if (!account && !percentText) continue;
    if (!isValidAccountName(account)) return { error: `"${row.account.trim() || '(empty)'}" isn't a valid account name.` };
    if (author && account === author.toLowerCase()) return { error: "You can't add yourself as a beneficiary." };
    const percent = Number(percentText);
    if (!percentText || !Number.isFinite(percent) || percent <= 0 || percent > 100) {
      return { error: `Set a share between 0.01% and 100% for @${account}.` };
    }
    const weight = Math.round(percent * 100);
    if (Math.abs(weight - percent * 100) > 1e-6) return { error: `Use at most two decimals for @${account}'s share.` };
    if (out.some((b) => b.account === account)) return { error: `@${account} is listed twice.` };
    out.push({ account, weight });
  }
  if (out.length > MAX_BENEFICIARIES) return { error: `At most ${MAX_BENEFICIARIES} beneficiaries.` };
  const total = out.reduce((sum, b) => sum + b.weight, 0);
  if (total > 10000) return { error: `Shares add up to ${total / 100}%; the total can't exceed 100%.` };
  // The chain requires them sorted by account name
  out.sort((a, b) => (a.account < b.account ? -1 : a.account > b.account ? 1 : 0));
  return { beneficiaries: out };
}
