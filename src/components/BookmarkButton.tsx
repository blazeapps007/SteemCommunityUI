import { useLocation, useNavigate } from 'react-router-dom';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useBookmark } from '@/services/bookmarks.service';

interface BookmarkButtonProps {
  postId: string;
  className?: string;
  iconClassName?: string;
}

/** Save / unsave a post (stored in this browser). Signed-out visitors are sent to log in. */
export function BookmarkButton({ postId, className = '', iconClassName = 'h-3.5 w-3.5' }: BookmarkButtonProps) {
  const [saved, toggle] = useBookmark(postId);
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        if (!toggle()) navigate('/login', { state: { from: location.pathname + location.search } });
      }}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from saved posts' : 'Save post'}
      title={saved ? 'Saved — click to remove' : 'Save post'}
      className={className}
    >
      {saved ? <BookmarkCheck className={`${iconClassName} text-primary`} /> : <Bookmark className={iconClassName} />}
    </button>
  );
}
