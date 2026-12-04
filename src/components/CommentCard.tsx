import { Link, useLocation } from 'react-router-dom';
import { CornerDownRight, MessageCircle } from 'lucide-react';
import { motion } from 'framer-motion';
import type { Post } from '@/services/api.interface';

interface CommentCardProps {
  comment: Post;
  index?: number;
  fromLabel?: string;
}

/**
 * A comment in a feed: who it replies to, the post it belongs to, and a snippet. Opens the
 * comment's own URL, which shows the root post with this comment highlighted in its thread.
 */
export function CommentCard({ comment, index = 0, fromLabel = 'Comments' }: CommentCardProps) {
  const location = useLocation();
  const rootTitle = comment.title.replace(/^RE:\s*/i, '');
  const date = new Date(comment.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index, 10) * 0.03 }}
    >
      <Link
        to={`/post/${comment.id}`}
        state={{ from: { label: fromLabel, path: location.pathname + location.search } }}
        className="block rounded-xl border border-border/60 bg-card/60 p-4 hover:border-primary/40 hover:bg-card transition-colors"
      >
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
          <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
          <span>
            Replied to <span className="font-medium text-foreground">@{comment.parentAuthor}</span>
          </span>
          <span>·</span>
          <span>{date}</span>
          {comment.communityTitle && (
            <>
              <span>·</span>
              <span>in {comment.communityTitle}</span>
            </>
          )}
        </p>
        <p className="mt-1.5 text-sm font-heading font-semibold text-foreground/90 line-clamp-1">on “{rootTitle}”</p>
        <p className="mt-1 text-sm text-muted-foreground leading-relaxed line-clamp-3">{comment.excerpt || '…'}</p>
        <div className="mt-2.5 flex items-center gap-4 text-xs text-muted-foreground font-mono">
          <span>▲ {comment.votes}</span>
          <span className="flex items-center gap-1">
            <MessageCircle className="h-3 w-3" /> {comment.commentCount}
          </span>
          {comment.payout > 0 && <span className="font-semibold text-green-500 dark:text-green-400">${comment.payout.toFixed(2)}</span>}
        </div>
      </Link>
    </motion.div>
  );
}
