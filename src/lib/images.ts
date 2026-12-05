/**
 * Post images resized and converted to WebP by Vercel's Image Optimization (/_vercel/image), cached at
 * the CDN. Steem's own resize proxy (steemitimages.com/<w>x<h>/…) currently answers "Not found".
 *
 * Only hosts in OPTIMIZED_HOSTS go through it (vercel.json `images.remotePatterns` must list the same);
 * other images, animated GIFs and data URLs keep their original URL. Off in the dev server (there is no
 * /_vercel/image there) unless VITE_IMAGE_OPTIMIZER=vercel; VITE_IMAGE_OPTIMIZER=off turns it off.
 * Components fall back to the original URL if an optimized image fails to load (see OptimizedImage).
 */

const setting = (import.meta.env.VITE_IMAGE_OPTIMIZER as string | undefined)?.trim().toLowerCase();
export const IMAGE_OPTIMIZER_ON = setting === 'vercel' || (setting !== 'off' && !import.meta.env.DEV);

/** Widths the optimizer accepts: must match vercel.json `images.sizes` */
export const IMAGE_SIZES = [128, 256, 384, 640, 828, 1080, 1200] as const;
/** Must match vercel.json `images.qualities` */
const QUALITY = 75;

/** Must match vercel.json `images.remotePatterns` */
export const OPTIMIZED_HOSTS = new Set([
  'cdn.steemitimages.com',
  'steemitimages.com',
  'images.hive.blog',
  'img.youtube.com',
  'i.ytimg.com',
  'upload.wikimedia.org',
  'pbs.twimg.com',
  'i.imgur.com',
]);

export function canOptimize(url: string | null | undefined): url is string {
  if (!IMAGE_OPTIMIZER_ON || !url) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !OPTIMIZED_HOSTS.has(u.hostname)) return false;
    // Avatars redirect; GIFs may be animated
    return !u.pathname.startsWith('/u/') && !/\.gif$/i.test(u.pathname);
  } catch {
    return false;
  }
}

/** The smallest allowed width at least `width` wide */
function snap(width: number): number {
  return IMAGE_SIZES.find((s) => s >= width) ?? IMAGE_SIZES[IMAGE_SIZES.length - 1];
}

/** `url` at (at least) `width` pixels wide, or `url` itself when it isn't optimized */
export function optimizedImage(url: string, width: number): string {
  if (!canOptimize(url)) return url;
  return `/_vercel/image?url=${encodeURIComponent(url)}&w=${snap(width)}&q=${QUALITY}`;
}

/** srcset for an image shown `displayWidth` CSS pixels wide: 1x and 2x; undefined when not optimized */
export function densitySrcSet(url: string, displayWidth: number): string | undefined {
  if (!canOptimize(url)) return undefined;
  const one = optimizedImage(url, displayWidth);
  const two = optimizedImage(url, displayWidth * 2);
  return one === two ? undefined : `${one} 1x, ${two} 2x`;
}

/** srcset with width descriptors, for images whose width depends on the layout (use with `sizes`) */
export function widthSrcSet(url: string, widths: number[]): string | undefined {
  if (!canOptimize(url)) return undefined;
  return [...new Set(widths.map(snap))].map((w) => `${optimizedImage(url, w)} ${w}w`).join(', ');
}
