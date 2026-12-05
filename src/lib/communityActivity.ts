/**
 * The owner's communities for the About page and the Write page's community picker, grouped and ordered
 * by how much they're used. Dependency-free: shared by server/about.ts (/api/about) and, as a fallback,
 * the browser (useCommunityActivity).
 */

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

/** bridge.list_all_subscriptions rows ([id, title, role, roleTitle]), highest role first */
export function parseSubscriptions(raw: [string, string, string, string][] | null | undefined): SubscribedCommunity[] {
  return (raw || [])
    .map(([id, title, role, roleTitle]) => ({ id, title: title || id, role: role || 'guest', roleTitle: roleTitle || '' }))
    .sort((a, b) => (ROLE_RANK[a.role] ?? 9) - (ROLE_RANK[b.role] ?? 9) || a.title.localeCompare(b.title));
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

export interface CommunityGroups {
  /** Communities where they are owner, admin or mod */
  run: CommunityActivity[];
  /** Other communities they published posts in (subscribed or not) */
  publish: CommunityActivity[];
  /** Every other community they're subscribed to or have commented in */
  subscribed: CommunityActivity[];
}

/** A post or comment of the owner: where it was published and when (ISO, UTC) */
export interface Contribution {
  community?: string | null;
  communityTitle?: string | null;
  createdAt: string;
}

export const RUN_ROLES = ['owner', 'admin', 'mod'];

/**
 * Groups the owner's communities, each group ordered by posts, then comments, then most recent activity,
 * then name. `posts` are the owner's own top-level posts (no resteems).
 */
export function groupCommunities(
  subs: SubscribedCommunity[],
  posts: Contribution[],
  comments: Contribution[],
): CommunityGroups {
  const map = new Map<string, CommunityActivity>();
  const entry = (id: string, title?: string | null) => {
    let e = map.get(id);
    if (!e) map.set(id, (e = { id, title: title || id, posts: 0, comments: 0, lastActive: '' }));
    return e;
  };
  for (const s of subs) Object.assign(entry(s.id, s.title), { role: s.role, roleTitle: s.roleTitle });
  const count = (items: Contribution[], field: 'posts' | 'comments') => {
    for (const item of items) {
      if (!item.community) continue;
      const e = entry(item.community, item.communityTitle);
      e[field]++;
      if (item.createdAt > e.lastActive) e.lastActive = item.createdAt;
    }
  };
  count(posts, 'posts');
  count(comments, 'comments');

  const byActivity = (a: CommunityActivity, b: CommunityActivity) =>
    b.posts - a.posts ||
    b.comments - a.comments ||
    b.lastActive.localeCompare(a.lastActive) ||
    a.title.localeCompare(b.title);
  const all = [...map.values()];
  const isRun = (c: CommunityActivity) => RUN_ROLES.includes(c.role ?? '');
  return {
    run: all.filter(isRun).sort(byActivity),
    publish: all.filter((c) => !isRun(c) && c.posts > 0).sort(byActivity),
    subscribed: all.filter((c) => !isRun(c) && c.posts === 0).sort(byActivity),
  };
}
