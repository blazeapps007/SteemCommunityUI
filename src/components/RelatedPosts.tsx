import { OptimizedImage } from '@/components/OptimizedImage';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchPostIndex } from '@/services/steem.posts';
import { relatedPosts } from '@/lib/related';
import { shortPath } from '@/lib/postText';
import { siteConfig } from '@/config/site';

/** Up to four of the owner's posts sharing the most topics with this one (from /api/archive). */
export function RelatedPosts({ permlink, tags }: { permlink: string; tags: string[] }) {
  const { data } = useQuery({ queryKey: ['post-index'], queryFn: fetchPostIndex, staleTime: 10 * 60 * 1000 });
  const related = useMemo(() => relatedPosts(data ?? [], { permlink, tags }, 4), [data, permlink, tags]);
  if (!related.length) return null;

  return (
    <section aria-labelledby="related-heading" className="mb-10">
      <h2 id="related-heading" className="font-heading text-lg font-bold text-foreground mb-3">
        Related posts
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {related.map((p) => (
          <Link
            key={p.permlink}
            to={p.id ? shortPath(p.id, p.title) : `/post/${siteConfig.ownerAccount}/${p.permlink}`}
            className="group flex gap-3 p-3 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors"
          >
            {p.image && (
              <OptimizedImage
                src={p.image}
                displayWidth={80}
                alt=""
                width={80}
                height={64}
                className="h-16 w-20 shrink-0 rounded-md object-cover"
              />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-snug text-foreground group-hover:text-primary transition-colors line-clamp-2">
                {p.title}
              </p>
              <time dateTime={p.created} className="text-xs text-muted-foreground font-mono">
                {new Date(p.created).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </time>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
