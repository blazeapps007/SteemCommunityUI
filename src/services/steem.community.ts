import { steemRpc } from './steem.rpc';
import { parseSubscriptions, type SubscribedCommunity } from '@/lib/communityActivity';

export type { SubscribedCommunity };

/** Communities `account` is subscribed to, highest role first (bridge.list_all_subscriptions). */
export async function fetchSubscribedCommunities(account: string): Promise<SubscribedCommunity[]> {
  return parseSubscriptions(await steemRpc<[string, string, string, string][]>('bridge.list_all_subscriptions', { account }));
}
