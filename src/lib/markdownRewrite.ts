import { canOptimize, optimizedImage, widthSrcSet } from '@/lib/images';

type HastNode = { type: string; tagName?: string; properties?: Record<string, unknown> };

/** For MarkdownPreview's `rehypeRewrite`: images in post and comment bodies load lazily, off the main thread. */
export function lazyImages(node: HastNode) {
  if (node.type === 'element' && node.tagName === 'img') {
    node.properties = { ...node.properties, loading: 'lazy', decoding: 'async' };
  }
}

/**
 * For an article body: lazy images, served resized through the image optimizer (src/lib/images.ts) at the
 * article's width. The original URL stays in data-original for `restoreFailedImages`.
 */
export function optimizedBodyImages(node: HastNode) {
  lazyImages(node);
  if (node.type !== 'element' || node.tagName !== 'img') return;
  const src = typeof node.properties?.src === 'string' ? node.properties.src : '';
  if (!canOptimize(src)) return;
  node.properties = {
    ...node.properties,
    src: optimizedImage(src, 828),
    srcSet: widthSrcSet(src, [640, 828, 1080, 1200]),
    sizes: '(max-width: 768px) 100vw, 720px',
    dataOriginal: src,
  };
}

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
