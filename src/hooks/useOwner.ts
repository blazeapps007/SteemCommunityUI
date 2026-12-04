import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { siteConfig } from '@/config/site';
import { fetchAccounts, fetchFollowCount } from '@/services/steem.accounts';
import { fetchBlogArchive, fetchBlogTags, fetchOwnComments } from '@/services/steem.posts';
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

/** Most-used tags on the owner's own posts. Falls back to [] while loading. */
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

/** Every comment the owner wrote (for community activity) */
export function useOwnComments() {
  return useQuery({
    queryKey: ['own-comments', siteConfig.ownerAccount],
    queryFn: fetchOwnComments,
    staleTime: STALE,
  });
}

export interface CommunityActivity {
  id: string;
  title: string;
  /** owner | admin | mod | member | guest | muted, when subscribed */
  role?: string;
  roleTitle?: string;
  posts: number;
  comments: number;
  /** ISO date of the owner's latest post or comment there ('' if none) */
  lastActive: string;
}

const RUN_ROLES = ['owner', 'admin', 'mod'];

/**
 * The owner's communities in three groups, each ordered by how much they use them
 * (posts, then comments, then most recent activity, then name):
 * - `run`: communities where they are owner, admin or mod
 * - `publish`: other communities they published posts in (subscribed or not)
 * - `subscribed`: other communities they're subscribed to (at most commented in)
 * Communities they only commented in without subscribing are left out.
 */
export function useCommunityActivity() {
  const owner = siteConfig.ownerAccount;
  const { data: subs, isLoading: subsLoading } = useCommunities(owner);
  const { data: archive, isLoading: archiveLoading } = useBlogArchive();
  const { data: comments, isLoading: commentsLoading } = useOwnComments();

  const groups = useMemo(() => {
    const map = new Map<string, CommunityActivity>();
    const entry = (id: string, title?: string) => {
      let e = map.get(id);
      if (!e) map.set(id, (e = { id, title: title || id, posts: 0, comments: 0, lastActive: '' }));
      return e;
    };
    for (const s of subs ?? []) Object.assign(entry(s.id, s.title), { role: s.role, roleTitle: s.roleTitle });
    for (const p of archive ?? []) {
      if (p.rebloggedBy || p.author.username !== owner || !p.community) continue;
      const e = entry(p.community, p.communityTitle);
      e.posts++;
      if (p.createdAt > e.lastActive) e.lastActive = p.createdAt;
    }
    for (const c of comments ?? []) {
      if (!c.community) continue;
      const e = entry(c.community, c.communityTitle);
      e.comments++;
      if (c.createdAt > e.lastActive) e.lastActive = c.createdAt;
    }

    const byActivity = (a: CommunityActivity, b: CommunityActivity) =>
      b.posts - a.posts ||
      b.comments - a.comments ||
      b.lastActive.localeCompare(a.lastActive) ||
      a.title.localeCompare(b.title);
    const all = [...map.values()];
    const isRun = (c: CommunityActivity) => RUN_ROLES.includes(c.role ?? '');
    // `role` is set only for subscriptions
    const isSubscribed = (c: CommunityActivity) => !!c.role;
    return {
      run: all.filter(isRun).sort(byActivity),
      publish: all.filter((c) => !isRun(c) && c.posts > 0).sort(byActivity),
      subscribed: all.filter((c) => !isRun(c) && c.posts === 0 && isSubscribed(c)).sort(byActivity),
    };
  }, [subs, archive, comments, owner]);

  return { ...groups, isLoading: subsLoading || archiveLoading, commentsLoading };
}
