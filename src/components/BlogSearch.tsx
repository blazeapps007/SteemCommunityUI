import { OptimizedImage } from '@/components/OptimizedImage';
import { postPath } from '@/lib/postLink';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Loader2, Repeat2 } from 'lucide-react';
import { useBlogArchive } from '@/hooks/useOwner';
import type { Post } from '@/services/api.interface';

interface BlogSearchProps {
  onClose?: () => void;
  autoFocus?: boolean;
  className?: string;
}

const MAX_RESULTS = 8;

/** Client-side search over the owner's blog archive (titles and tags). */
export function BlogSearch({ onClose, autoFocus, className = '' }: BlogSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // The archive (every post) loads only once the search box is used, not on every page load
  const [wanted, setWanted] = useState(!!autoFocus);
  const { data: archive, isLoading } = useBlogArchive(wanted);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const results = useMemo<Post[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q || !archive) return [];
    return archive
      .filter(p => p.title.toLowerCase().includes(q) || p.tags.some(t => t.includes(q)))
      .slice(0, MAX_RESULTS);
  }, [query, archive]);

  useEffect(() => {
    setOpen(query.trim().length > 0);
    setActiveIdx(-1);
  }, [query]);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);

  const goTo = (post: Post) => {
    navigate(postPath(post), { state: { from: { label: 'Search', path: location.pathname } } });
    setQuery('');
    setOpen(false);
    onClose?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); onClose?.(); return; }
    if (!open || results.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, results.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, -1)); }
    if (e.key === 'Enter' && activeIdx >= 0) { e.preventDefault(); goTo(results[activeIdx]); }
  };

  const highlight = (text: string, q: string) => {
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (!q || idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="bg-primary/20 text-primary rounded-sm">{text.slice(idx, idx + q.length)}</mark>
        {text.slice(idx + q.length)}
      </>
    );
  };

  const q = query.trim();
  const searching = open && isLoading;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="absolute left-3 h-4 w-4 text-muted-foreground pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => { setWanted(true); if (q) setOpen(true); }}
          placeholder="Search the blog..."
          aria-label="Search the blog"
          className="w-full pl-9 pr-8 py-1.5 rounded-md bg-muted border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
        />
        {searching ? (
          <Loader2 className="absolute right-2.5 h-3.5 w-3.5 text-muted-foreground animate-spin" />
        ) : query ? (
          <button
            className="absolute right-2 text-muted-foreground hover:text-foreground p-1"
            onMouseDown={() => { setQuery(''); setOpen(false); onClose?.(); }}
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {open && results.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-[100] rounded-xl border border-border bg-card shadow-xl overflow-hidden">
          {results.map((post, i) => (
            <button
              key={post.id}
              onMouseDown={() => goTo(post)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                i === activeIdx ? 'bg-muted' : 'hover:bg-muted/60'
              } ${i !== results.length - 1 ? 'border-b border-border/40' : ''}`}
            >
              <OptimizedImage src={post.coverImage} displayWidth={48} alt="" className="h-9 w-12 rounded object-cover shrink-0 bg-muted" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground leading-tight line-clamp-1">{highlight(post.title, q)}</p>
                <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                  {post.rebloggedBy && <Repeat2 className="h-3 w-3 shrink-0" />}
                  {new Date(post.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  {post.tags.length > 0 && <span className="font-mono"> · #{post.tags.slice(0, 3).join(' #')}</span>}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {open && q && results.length === 0 && !isLoading && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-[100] rounded-xl border border-border bg-card shadow-xl px-4 py-3 text-sm text-muted-foreground">
          No posts match "{q}"
        </div>
      )}
    </div>
  );
}
