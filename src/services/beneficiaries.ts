import { toBeneficiaries, type Beneficiary, type BeneficiaryInput } from '@/lib/beneficiaries';
import { fetchAccounts } from './steem.accounts';

/**
 * Validates beneficiary rows and checks that every account exists, so a typo fails here rather than
 * after signing. Returns the chain-ready list (sorted, basis points); throws an Error to show the user.
 */
export async function resolveBeneficiaries(rows: BeneficiaryInput[], author: string): Promise<Beneficiary[]> {
  const result = toBeneficiaries(rows, author);
  if (result.error !== undefined) throw new Error(result.error);
  const list = result.beneficiaries;
  if (!list.length) return [];
  const found = new Set((await fetchAccounts(list.map((b) => b.account))).map((a) => a.account));
  const missing = list.filter((b) => !found.has(b.account)).map((b) => `@${b.account}`);
  if (missing.length) throw new Error(`No Steem account named ${missing.join(', ')}.`);
  return list;
}
