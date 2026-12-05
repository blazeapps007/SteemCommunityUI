import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { siteConfig } from '@/config/site';
import { fetchAccounts, fetchFollowCount, parseProfile } from '@/services/steem.accounts';
import { fetchBlogArchive, fetchBlogPage, fetchBlogTags, fetchOwnComments } from '@/services/steem.posts';
import { fetchSubscribedCommunities } from '@/services/steem.community';
import { fetchAboutSummary } from '@/services/about';
import { groupCommunities, type CommunityActivity, type CommunityGroups } from '@/lib/communityActivity';

const STALE = 10 * 60 * 1000;

/** The site owner's Steem profile (name, about, avatar, cover, location, website…), from /api/about when served */
export function useOwnerProfile() {
  return useQuery({
    queryKey: ['owner-profile', siteConfig.ownerAccount],
    queryFn: async () => {
      const summary = await fetchAboutSummary();
      if (summary) return parseProfile(summary.account);
      return (await fetchAccounts([siteConfig.ownerAccount]))[0] ?? null;
    },
    staleTime: STALE,
  });
}

export function useOwnerFollowCount() {
  return useQuery({
    queryKey: ['owner-follow-count', siteConfig.ownerAccount],
    queryFn: async () => (await fetchAboutSummary())?.followCount ?? fetchFollowCount(siteConfig.ownerAccount),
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

/**
 * All the owner's posts plus recent resteems (see fetchBlogArchive). Shared by tag pages, search and
 * About. It is several MB, so pass `enabled: false` until it's actually needed.
 */
export function useBlogArchive(enabled = true) {
  return useQuery({
    queryKey: ['blog-archive', siteConfig.ownerAccount],
    queryFn: fetchBlogArchive,
    staleTime: STALE,
    enabled,
  });
}

/** The owner's most used topics (from /api/tags, cached at the CDN) */
export function useBlogTags(limit = 10) {
  const { data } = useQuery({
    queryKey: ['blog-tags', siteConfig.ownerAccount],
    queryFn: fetchBlogTags,
    staleTime: STALE,
  });
  return useMemo(() => (data ?? []).slice(0, limit), [data, limit]);
}

export function useCommunities(account: string | null | undefined = siteConfig.ownerAccount) {
  return useQuery({
    queryKey: ['communities', account],
    queryFn: () => fetchSubscribedCommunities(account!),
    enabled: !!account,
    staleTime: STALE,
  });
}

/** The owner's newest own posts (no resteems), for About's "Recent writing": one small bridge call */
export function useRecentPosts(limit = 3) {
  return useQuery({
    queryKey: ['recent-posts', siteConfig.ownerAccount, limit],
    queryFn: async () => (await fetchBlogPage('posts', limit)).posts,
    staleTime: STALE,
  });
}

export type { CommunityActivity, CommunityGroups };

const NO_COMMUNITIES: CommunityGroups = { run: [], publish: [], subscribed: [] };

/** Without /api/about: subscriptions, every own post and every comment, read from the chain here (slow) */
async function loadCommunityActivity(): Promise<CommunityGroups & { complete: boolean }> {
  const [subs, archive, comments] = await Promise.all([
    fetchSubscribedCommunities(siteConfig.ownerAccount),
    fetchBlogArchive(),
    fetchOwnComments(),
  ]);
  const own = archive.filter((p) => !p.rebloggedBy && p.author.username === siteConfig.ownerAccount);
  return { ...groupCommunities(subs, own, comments), complete: true };
}

/** While the server is still loading posts and comments (cold start), ask again this often, a few times */
const INCOMPLETE_RETRY = 3000;
const INCOMPLETE_TRIES = 5;

/**
 * The owner's communities in three groups, each ordered by how much they use them (posts, then comments,
 * then most recent activity, then name); see groupCommunities. From /api/about, which caches it.
 */
export function useCommunityActivity() {
  const { data, isLoading } = useQuery({
    queryKey: ['community-activity', siteConfig.ownerAccount],
    queryFn: async () => {
      const summary = await fetchAboutSummary();
      return summary ? { ...summary.communities, complete: summary.complete } : loadCommunityActivity();
    },
    staleTime: STALE,
    refetchInterval: (query) =>
      query.state.data && !query.state.data.complete && query.state.dataUpdateCount < INCOMPLETE_TRIES ? INCOMPLETE_RETRY : false,
  });
  const { run, publish, subscribed } = data ?? NO_COMMUNITIES;
  return { run, publish, subscribed, isLoading };
}
