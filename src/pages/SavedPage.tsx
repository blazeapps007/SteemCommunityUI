import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { ArticleCard } from '@/components/ArticleCard';
import { useAppStore } from '@/store/useAppStore';
import { useBookmarkIds } from '@/services/bookmarks.service';
import { fetchPost } from '@/services/steem.posts';
import { useSeo } from '@/hooks/useSeo';

export default function SavedPage() {
  useSeo({ title: 'Saved posts', noindex: true });
  const currentUser = useAppStore((s) => s.currentUser);
  const ids = useBookmarkIds();

  // Saved posts load from the chain; ones that fail (e.g. deleted) are skipped
  const { data: posts = [], isLoading } = useQuery({
    queryKey: ['saved-posts', ids],
    queryFn: async () => {
      const results = await Promise.allSettled(
        ids.map((id) => {
          const [author, ...rest] = id.split('/');
          return fetchPost(author, rest.join('/'), currentUser?.username);
        }),
      );
      return results.flatMap((r) => (r.status === 'fulfilled' && r.value?.author.username ? [r.value] : []));
    },
    enabled: ids.length > 0,
    placeholderData: (prev) => prev?.filter((p) => ids.includes(p.id)),
  });

  return (
    <Layout>
      <div className="reading-width space-y-6">
        <h1 className="font-heading text-2xl font-bold text-foreground flex items-center gap-2">
          <Bookmark className="h-6 w-6 text-primary" /> Saved Posts
        </h1>
        {!currentUser ? (
          <p className="text-center text-muted-foreground py-12">
            <Link to="/login" state={{ from: '/saved' }} className="text-primary hover:underline">Sign in</Link> to save posts.
          </p>
        ) : ids.length === 0 ? (
          <p className="text-center text-muted-foreground py-12">
            No saved posts yet. Tap the bookmark icon on a post to save it here. Saved posts stay in this browser.
          </p>
        ) : isLoading ? (
          <div className="space-y-4">
            {ids.slice(0, 3).map((id) => <div key={id} className="h-32 rounded-xl bg-muted animate-pulse" />)}
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post, i) => <ArticleCard key={post.id} post={post} index={i} fromLabel="Saved" />)}
          </div>
        )}
      </div>
    </Layout>
  );
}
