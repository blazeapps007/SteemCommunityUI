import { canOptimize, optimizedImage, widthSrcSet } from '@/lib/images';

type HastNode = { type: string; tagName?: string; properties?: Record<string, unknown> };

/** For MarkdownPreview's `rehypeRewrite`: images in post and comment bodies load lazily, off the main thread. */
export function lazyImages(node: HastNode) {
  if (node.type === 'element' && node.tagName === 'img') {
    node.properties = { ...node.properties, loading: 'lazy', decoding: 'async' };
  }
}

/**
 * A `rehypeRewrite` for markdown bodies: lazy images, served resized through the image optimizer
 * (src/lib/images.ts) for a column `width` px wide. The original URL stays in data-original for
 * `restoreFailedImages`.
 */
function optimizedImages(width: number, widths: number[], sizes: string) {
  return (node: HastNode) => {
    lazyImages(node);
    if (node.type !== 'element' || node.tagName !== 'img') return;
    const src = typeof node.properties?.src === 'string' ? node.properties.src : '';
    if (!canOptimize(src)) return;
    node.properties = {
      ...node.properties,
      src: optimizedImage(src, width),
      srcSet: widthSrcSet(src, widths),
      sizes,
      dataOriginal: src,
    };
  };
}

/** Images in an article body (up to 720 px wide) */
export const optimizedBodyImages = optimizedImages(828, [640, 828, 1080, 1200], '(max-width: 768px) 100vw, 720px');

/** Images in a comment (a narrower, indented column) */
export const optimizedCommentImages = optimizedImages(640, [384, 640, 828, 1080], '(max-width: 768px) 90vw, 640px');

/**
 * Capture-phase `error` listener for a container of optimized body images: an image the optimizer failed
 * to serve switches to its original URL. Returns the cleanup.
 */
export function restoreFailedImages(container: HTMLElement): () => void {
  const onError = (e: Event) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset.original || img.src === img.dataset.original) return;
    img.removeAttribute('srcset');
    img.removeAttribute('sizes');
    img.src = img.dataset.original;
  };
  container.addEventListener('error', onError, true);
  return () => container.removeEventListener('error', onError, true);
}
