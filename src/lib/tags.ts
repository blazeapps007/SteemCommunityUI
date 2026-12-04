/**
 * Topic tags of posts. Dependency-free: used by the app (src/services/steem.posts.ts) and by
 * server/tags.ts (/api/tags), so both count topics the same way.
 */

export interface TagCount {
  tag: string;
  count: number;
}

/** A post's topics from its json_metadata tags: lowercased, unique, without community ids (hive-123456) */
export function extractTags(meta: { tags?: unknown } | null | undefined): string[] {
  const tags = Array.isArray(meta?.tags) ? meta.tags : [];
  return [
    ...new Set(
      tags
        .filter((t): t is string => typeof t === 'string' && !!t && !/^hive-\d+$/.test(t))
        .map((t) => t.toLowerCase()),
    ),
  ];
}

/** Tag usage across posts (one tag list per post), most used first, then alphabetical */
export function countTags(tagLists: Iterable<string[]>): TagCount[] {
  const counts = new Map<string, number>();
  for (const tags of tagLists) for (const t of tags) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({ tag, count }));
}
