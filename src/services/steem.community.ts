import { steemRpc } from './steem.rpc';

/** A community an account is subscribed to, with that account's role in it. */
export interface SubscribedCommunity {
  /** Community account name, e.g. hive-151113 — also the parent_permlink for posting into it */
  id: string;
  title: string;
  /** owner | admin | mod | member | guest | muted */
  role: string;
  /** Custom title the community gave the account, if any */
  roleTitle: string;
}

const ROLE_RANK: Record<string, number> = { owner: 0, admin: 1, mod: 2, member: 3, guest: 4, muted: 5 };

/** Communities `account` is subscribed to, highest role first (bridge.list_all_subscriptions). */
export async function fetchSubscribedCommunities(account: string): Promise<SubscribedCommunity[]> {
  const raw = await steemRpc<[string, string, string, string][]>('bridge.list_all_subscriptions', { account });
  return (raw || [])
    .map(([id, title, role, roleTitle]) => ({ id, title: title || id, role: role || 'guest', roleTitle: roleTitle || '' }))
    .sort((a, b) => (ROLE_RANK[a.role] ?? 9) - (ROLE_RANK[b.role] ?? 9) || a.title.localeCompare(b.title));
}
