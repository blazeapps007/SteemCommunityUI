import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { ArticleCard } from "@/components/ArticleCard";
import { CommentCard } from "@/components/CommentCard";
import { ArticleCardSkeleton } from "@/components/ArticleCardSkeleton";
import type { Post } from "@/services/api.interface";
import { BookOpen, PenLine, MessageSquareReply, Hash } from "lucide-react";
import { fetchBlogPage, type FeedCursor, type BlogSort } from "@/services/steem.posts";
import { useAppStore } from "@/store/useAppStore";
import { useBlogTags } from "@/hooks/useOwner";
import { useSeo } from '@/hooks/useSeo';

const PAGE_SIZE = 20;

const tabs: { key: BlogSort; label: string; icon: React.ElementType; hint: string }[] = [
  { key: "blog", label: "Blog", icon: BookOpen, hint: "Everything on my blog, including resteems" },
  { key: "posts", label: "My Posts", icon: PenLine, hint: "Only posts I wrote" },
  { key: "comments", label: "Comments", icon: MessageSquareReply, hint: "Replies I wrote, opened in their thread" },
];

export default function HomePage() {
  useSeo({ path: '/' });
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: BlogSort = tabParam === "posts" || tabParam === "comments" ? tabParam : "blog";

  const { currentUser } = useAppStore();
  const observer = currentUser?.username;
  const tags = useBlogTags(8);

  const [posts, setPosts] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<FeedCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  // Bumped on every reset so stale responses from a previous tab/user are ignored
  const generation = useRef(0);

  const changeTab = (next: BlogSort) => {
    setSearchParams(next === "blog" ? {} : { tab: next }, { replace: true });
  };

  useEffect(() => {
    const gen = ++generation.current;
    setLoading(true);
    setError(false);
    setPosts([]);
    setCursor(null);
    fetchBlogPage(tab, PAGE_SIZE, observer)
      .then(({ posts: p, next }) => {
        if (gen !== generation.current) return;
        setPosts(p);
        setCursor(next);
      })
      .catch(() => { if (gen === generation.current) setError(true); })
      .finally(() => { if (gen === generation.current) setLoading(false); });
  }, [tab, observer]);

  const loadMore = useCallback(() => {
    if (!cursor || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    fetchBlogPage(tab, PAGE_SIZE, observer, cursor)
      .then(({ posts: p, next }) => {
        if (gen !== generation.current) return;
        setPosts((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...p.filter((x) => !seen.has(x.id))];
        });
        setCursor(next);
      })
      .catch(() => { if (gen === generation.current) setCursor(null); })
      .finally(() => setLoadingMore(false));
  }, [cursor, loadingMore, tab, observer]);

  // Infinite scroll: load the next page when the sentinel nears the viewport
  const observerRef = useRef<IntersectionObserver | null>(null);
  const sentinelRef = useCallback(
    (node: HTMLDivElement | null) => {
      observerRef.current?.disconnect();
      if (!node) return;
      observerRef.current = new IntersectionObserver(
        (entries) => { if (entries[0].isIntersecting) loadMore(); },
        { rootMargin: "400px" },
      );
      observerRef.current.observe(node);
    },
    [loadMore],
  );

  /* ── Right sidebar ─────────────────────────────────────────────── */
  const sidebar = (
    <>
      {tags.length > 0 && (
        <div className="rounded-lg bg-card border border-border p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
            <Hash className="h-3.5 w-3.5 text-primary" /> I write about
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {tags.map(({ tag }) => (
              <Link
                key={tag}
                to={`/tag/${tag}`}
                className="text-xs font-mono px-2 py-1 rounded-md bg-muted text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
              >
                #{tag}
              </Link>
            ))}
          </div>
        </div>
      )}
    </>
  );

  return (
    <Layout sidebar={sidebar}>
      {/* Feed header */}
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-lg font-heading font-bold text-foreground">
          {tab === "blog" ? "Latest on the blog" : tab === "posts" ? "Posts I wrote" : "Comments I wrote"}
        </h1>
        <div className="flex items-center gap-0.5 bg-muted/60 rounded-lg p-0.5">
          {tabs.map(({ key, label, icon: Icon, hint }) => (
            <button
              key={key}
              onClick={() => changeTab(key)}
              title={hint}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                tab === key ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3 w-3" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Posts */}
      {loading ? (
        <div className="space-y-0 sm:space-y-3">
          {[...Array(4)].map((_, i) => <ArticleCardSkeleton key={i} />)}
        </div>
      ) : (
        <div className="space-y-0 sm:space-y-3">
          {posts.map((post, i) =>
            tab === "comments" ? (
              <CommentCard key={post.id} comment={post} index={i % PAGE_SIZE} />
            ) : (
              <ArticleCard
                key={post.id}
                post={post}
                variant={i === 0 ? "featured" : "default"}
                index={i % PAGE_SIZE}
                fromLabel={tab === "blog" ? "Blog" : "My Posts"}
              />
            ),
          )}

          {loadingMore && (
            <div className="space-y-3">
              <ArticleCardSkeleton />
              <ArticleCardSkeleton />
            </div>
          )}
          {cursor && !loadingMore && <div ref={sentinelRef} className="h-2" />}

          {error && (
            <div className="text-center py-16 text-muted-foreground">
              <p className="text-sm">Couldn't reach the Steem blockchain. Try again in a moment.</p>
            </div>
          )}
          {!error && posts.length === 0 && (
            <div className="text-center py-16 text-muted-foreground">
              <Hash className="h-10 w-10 mx-auto mb-3 opacity-20" />
              <p className="text-sm">Nothing here yet. Check back soon!</p>
            </div>
          )}
        </div>
      )}
    </Layout>
  );
}
