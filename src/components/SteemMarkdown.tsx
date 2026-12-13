import { useEffect, useMemo, useRef } from 'react';
import MarkdownPreview from '@uiw/react-markdown-preview';
import { useTheme } from 'next-themes';
import { normalizeSteemMarkdown } from '@/lib/steemMarkdown';
import { optimizedBodyImages, optimizedCommentImages, restoreFailedImages } from '@/lib/markdownRewrite';
import { cn } from '@/lib/utils';

interface SteemMarkdownProps {
  /** Markdown/HTML as stored on Steem (footer already stripped) */
  body: string;
  /** `comment`: a smaller type size and image width for threads; otherwise the same look as a post */
  variant?: 'post' | 'comment';
  className?: string;
}

/**
 * A Steem post or comment body, rendered the same way everywhere (article, comments, editor preview):
 * Steem markdown normalized, the site's markdown theme (.md-preview-themed in index.css), colors from the
 * site's light/dark theme, images resized through the optimizer with a fallback to the original, and
 * long words, links and code kept inside the column.
 */
export function SteemMarkdown({ body, variant = 'post', className }: SteemMarkdownProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? restoreFailedImages(ref.current) : undefined), []);
  const { resolvedTheme } = useTheme();
  const source = useMemo(() => normalizeSteemMarkdown(body), [body]);

  return (
    <div
      ref={ref}
      className={cn('steem-markdown min-w-0', variant === 'comment' && 'steem-markdown-comment', className)}
      // The markdown library's own colors (code, tables, …) follow the site's theme, not the OS setting
      data-color-mode={resolvedTheme === 'light' ? 'light' : 'dark'}
    >
      <MarkdownPreview
        source={source}
        className="md-preview-themed"
        style={{ backgroundColor: 'transparent', color: 'inherit' }}
        rehypeRewrite={variant === 'comment' ? optimizedCommentImages : optimizedBodyImages}
      />
    </div>
  );
}
