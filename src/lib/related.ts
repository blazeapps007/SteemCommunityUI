/**
 * "Related posts": the owner's other posts that share the most topics with this one, newest first among
 * equals. Dependency-free: used by the article page and by server/pages.ts.
 */

export interface RelatedCandidate {
  permlink: string;
  tags: string[];
  created: string;
}

export function relatedPosts<T extends RelatedCandidate>(all: T[], current: { permlink: string; tags: string[] }, limit = 4): T[] {
  const wanted = new Set(current.tags);
  if (!wanted.size) return [];
  return all
    .filter((p) => p.permlink !== current.permlink)
    .map((p) => ({ p, shared: p.tags.filter((t) => wanted.has(t)).length }))
    .filter((x) => x.shared > 0)
    .sort((a, b) => b.shared - a.shared || b.p.created.localeCompare(a.p.created))
    .slice(0, limit)
    .map((x) => x.p);
}
