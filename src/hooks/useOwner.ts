import { useQuery, useQueryClient } from '@tanstack/react-query';
import { siteConfig } from '@/config/site';
import { fetchAccounts, fetchFollowCount } from '@/services/steem.accounts';
import { fetchBlogArchive, topTags } from '@/services/steem.posts';
import { fetchSubscribedCommunities } from '@/services/steem.community';

const STALE = 10 * 60 * 1000;

/** The site owner's Steem profile (name, about, avatar, cover, location, website…). */
export function useOwnerProfile() {
  return useQuery({
    queryKey: ['owner-profile', siteConfig.ownerAccount],
    queryFn: async () => (await fetchAccounts([siteConfig.ownerAccount]))[0] ?? null,
    staleTime: STALE,
  });
}

export function useOwnerFollowCount() {
  return useQuery({
    queryKey: ['owner-follow-count', siteConfig.ownerAccount],
    queryFn: () => fetchFollowCount(siteConfig.ownerAccount),
    staleTime: STALE,
  });
}

/** Adjust the cached owner follower count after a follow/unfollow (the chain index lags a little). */
export function useAdjustOwnerFollowers() {
  const queryClient = useQueryClient();
  return (delta: number) =>
    queryClient.setQueryData<{ follower_count: number; following_count: number }>(
      ['owner-follow-count', siteConfig.ownerAccount],
      (old) => (old ? { ...old, follower_count: Math.max(0, old.follower_count + delta) } : old),
    );
}

/** Up to ~500 most recent blog entries (incl. resteems). Shared by tags, search and About. */
export function useBlogArchive() {
  return useQuery({
    queryKey: ['blog-archive', siteConfig.ownerAccount],
    queryFn: fetchBlogArchive,
    staleTime: STALE,
  });
}

/** Most-used tags on the owner's own posts. Falls back to [] while loading. */
export function useBlogTags(limit = 10) {
  const { data } = useBlogArchive();
  return data ? topTags(data, limit) : [];
}

export function useCommunities(account: string | null | undefined = siteConfig.ownerAccount) {
  return useQuery({
    queryKey: ['communities', account],
    queryFn: () => fetchSubscribedCommunities(account!),
    enabled: !!account,
    staleTime: STALE,
  });
}
