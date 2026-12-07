import { OptimizedImage } from '@/components/OptimizedImage';
import { useEffect, useRef, useState } from 'react';
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom';
import MarkdownPreview from '@uiw/react-markdown-preview';
import { normalizeSteemMarkdown } from '@/lib/steemMarkdown';
import { Layout } from '@/components/Layout';
import { VoteButtons } from '@/components/VoteButtons';
import { CommentThread } from '@/components/CommentThread';
import { TagChip } from '@/components/TagChip';
import { fetchPost, resolveShortId } from '@/services/steem.posts';
import { fetchComments } from '@/services/steem.comments';
import { useAppStore } from '@/store/useAppStore';
import type { Post, Comment as CommentType } from '@/services/api.interface';
import { ArrowLeft, Clock, CornerDownRight, Pencil, Share2, User } from 'lucide-react';
import { isOwner } from '@/config/site';
import { BookmarkButton } from '@/components/BookmarkButton';
import { RoleBadge } from '@/components/RoleBadge';
import { isSpamAccount } from '@/lib/spam';
import { track } from '@vercel/analytics/react';
import { postPath } from '@/lib/postLink';
import { optimizedBodyImages, restoreFailedImages } from '@/lib/markdownRewrite';
import { useSeo } from '@/hooks/useSeo';
import { RelatedPosts } from '@/components/RelatedPosts';

export default function ArticlePage() {
  const { id, '*': rest, postId: shortParam, slug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const from = (location.state as { from?: { label: string; path: string } })?.from;
  const { currentUser } = useAppStore();
  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<CommentType[]>([]);
  const [loading, setLoading] = useState(true);
  // The post to show, as "author/permlink": from /post/author/permlink, or resolved from /p/<chain id>
  const [target, setTarget] = useState<string | null>(null);
  // Set when the URL points at a comment: the root post is shown and this comment highlighted
  const [focus, setFocus] = useState<{ id: string; author: string } | null>(null);

  const shortId = shortParam && /^\d+$/.test(shortParam) ? Number(shortParam) : null;
  const longId = id ? (rest ? `${id}/${rest}` : id) : null;

  useEffect(() => {
    if (longId) {
      if (longId.includes('/')) setTarget(longId);
      else setLoading(false);
      return;
    }
    if (shortId == null) {
      setLoading(false);
      return;
    }
    // Already showing it (we just swapped /post/… for its short link): nothing to resolve
    if (post?.postId === shortId) return;
    let cancelled = false;
    setLoading(true);
    resolveShortId(shortId)
      .then((ref) => {
        if (cancelled) return;
        if (ref) setTarget(`${ref.author}/${ref.permlink}`);
        else {
          setPost(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPost(null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // `post` is read only to skip re-resolving the post already on screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [longId, shortId]);

  useEffect(() => {
    if (!target) return;
    const [author, ...permParts] = target.split('/');
    const permlink = permParts.join('/');
    if (!author || !permlink) return;

    let cancelled = false;
    const observer = currentUser?.username;
    setLoading(true);
    setComments([]);
    setFocus(null);
    (async () => {
      // Spam accounts' posts and comments are hidden, so their links lead nowhere
      if (isSpamAccount(author)) throw new Error('hidden');
      const p = await fetchPost(author, permlink, observer);
      if (cancelled) return;
      if (p.depth && p.root) {
        // A comment link: show its thread's root post, with this comment highlighted in the thread
        setFocus({ id: p.id, author: p.author.username });
        const root = await fetchPost(p.root.author, p.root.permlink, observer);
        if (cancelled) return;
        setPost(root);
        setLoading(false);
        // Load the thread deep enough to reach the comment
        const thread = await fetchComments(root.author.username, p.root.permlink, observer, Math.max(6, p.depth));
        if (!cancelled) setComments(thread);
        return;
      }
      setPost(p);
      setLoading(false);
      const thread = await fetchComments(author, permlink, observer);
      if (!cancelled) setComments(thread);
    })().catch(() => {
      if (cancelled) return;
      setPost(null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // Vercel Analytics: one "Post view" event per post opened, so the dashboard lists posts by title
  // (page views alone are listed by address). Comment links count as a view of their post.
  useEffect(() => {
    if (!post) return;
    track('Post view', { title: post.title.slice(0, 255), path: postPath(post) });
    // once per post, not on every re-render of the same one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post?.id]);

  // Older links with a title slug (/p/114392917/some-title) show the canonical /p/114392917
  useEffect(() => {
    if (slug && shortId != null) navigate(`/p/${shortId}${location.hash}`, { replace: true, state: location.state });
  }, [slug, shortId, navigate, location.hash, location.state]);

  // Show the owner's posts under their short link, e.g. /p/114392917 (keeps #comments and history state)
  useEffect(() => {
    if (longId && post?.shortLink && post.postId && post.id === longId) {
      navigate(`${postPath(post)}${location.hash}`, { replace: true, state: location.state });
    }
  }, [longId, post, navigate, location.hash, location.state]);

  // Body images that the image optimizer fails to serve fall back to their original URL
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => (bodyRef.current ? restoreFailedImages(bodyRef.current) : undefined), [post]);

  // Only the owner's own posts are indexed, under their short link; comment links, resteemed posts and
  // missing posts are kept out of search
  const indexed = !!post?.shortLink && !focus;
  useSeo(
    post
      ? { title: post.title, description: post.excerpt, path: indexed ? postPath(post) : null, noindex: !indexed }
      : { noindex: !loading },
  );

  if (loading) {
    return (
      <Layout>
        <div className="reading-width animate-pulse space-y-6 py-8">
          <div className="h-8 bg-muted rounded w-3/4" />
          <div className="h-4 bg-muted rounded w-1/4" />
          <div className="h-64 bg-muted rounded-xl" />
          <div className="space-y-3">
            <div className="h-4 bg-muted rounded" />
            <div className="h-4 bg-muted rounded" />
            <div className="h-4 bg-muted rounded w-2/3" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!post) {
    return <Layout><div className="reading-width py-16 text-center text-muted-foreground">Post not found.</div></Layout>;
  }

  // Only the owner writes here (Write is theirs), so only they get Edit, on their own posts
  const canEdit = !!currentUser && isOwner(currentUser.username) && post.author.username === currentUser.username && !post.depth;
  // Edited more than a minute after it was published
  const edited = !!post.updatedAt && Date.parse(post.updatedAt) - Date.parse(post.createdAt) > 60_000;

  return (
    <Layout>
      <article className="reading-width">
        {/* Back navigation */}
        <button
          onClick={() => from ? navigate(from.path) : navigate(-1 as any)}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {from?.label || 'Feed'}
        </button>

        {focus && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-6 px-4 py-3 rounded-lg border border-primary/30 bg-primary/5 text-sm">
            <CornerDownRight className="h-4 w-4 text-primary shrink-0" />
            <span className="text-foreground/90">
              You're viewing a reply by <span className="font-semibold">@{focus.author}</span> on this post.
            </span>
            <button
              onClick={() => document.getElementById('focused-comment')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
              className="font-medium text-primary hover:underline"
            >
              Jump to reply ↓
            </button>
          </div>
        )}

        {/* Header */}
        <header className="space-y-4 mb-8">
          <h1 className="font-heading text-3xl md:text-4xl font-bold text-foreground leading-tight">{post.title}</h1>

          <div className="flex items-center gap-4">
            <Link to={`/user/${post.author.username}`} className="flex items-center gap-3 group">
              <img src={post.author.avatar} alt="" className="h-12 w-12 rounded-full" />
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-bold text-foreground group-hover:text-primary transition-colors">{post.author.displayName}</p>
                  <span className="text-sm text-muted-foreground">({post.author.reputation})</span>
                </div>
                {post.author.communityTitle && (
                  <RoleBadge title={post.author.communityTitle} role={post.author.communityRole} size="md" />
                )}
                <p className="text-sm text-muted-foreground flex items-center gap-2">
                  {new Date(post.createdAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                  <span>·</span>
                  <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{post.readingTime} min read</span>
                  {edited && (
                    <>
                      <span>·</span>
                      <span title={`Last edited ${new Date(post.updatedAt!).toLocaleString()}`}>Edited</span>
                    </>
                  )}
                </p>
              </div>
            </Link>
          </div>
        </header>

        {/* Cover — skipped when the body already shows that image, to avoid it appearing twice */}
        {post.coverImage && !post.body.includes(post.coverImage) && (
          <OptimizedImage src={post.coverImage} displayWidth={720} loading="eager" alt={post.title} className="w-full rounded-xl mb-8 shadow-soft" />
        )}

        {/* Body */}
        <div className="mb-8" data-color-mode="auto" ref={bodyRef}>
          <MarkdownPreview
            source={normalizeSteemMarkdown(post.body)}
            className="md-preview-themed"
            style={{ backgroundColor: 'transparent', color: 'inherit' }}
            rehypeRewrite={optimizedBodyImages}
          />
        </div>

        {/* Tags */}
        <div className="flex flex-wrap gap-2 mb-6">
          {post.tags.map(tag => <TagChip key={tag} name={tag} />)}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between py-4 border-y border-border mb-8">
          <div className="flex items-center gap-4">
            <VoteButtons postId={post.id} votes={post.votes} userVote={post.userVote} />
            <span className="text-sm font-semibold text-primary">${post.payout.toFixed(2)}</span>
          </div>
          <div className="flex items-center gap-2">
            {canEdit && (
              <Link
                to={`/write?edit=${encodeURIComponent(post.id)}`}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <Pencil className="h-4 w-4" /> Edit
              </Link>
            )}
            <button className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
              <Share2 className="h-5 w-5" />
            </button>
            <BookmarkButton
              postId={post.id}
              iconClassName="h-5 w-5"
              className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            />
          </div>
        </div>

        <RelatedPosts permlink={post.id.slice(post.id.indexOf('/') + 1)} tags={post.tags} />

        {/* Comments */}
        <div id="comments">
          <CommentThread postId={post.id} comments={comments} focusId={focus?.id} />
        </div>
      </article>
    </Layout>
  );
}
