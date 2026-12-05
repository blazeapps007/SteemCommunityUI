import { useState, type ImgHTMLAttributes } from 'react';
import { densitySrcSet, optimizedImage } from '@/lib/images';

interface Props extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet'> {
  src: string;
  /** Width the image is shown at, in CSS pixels: picks the size (1x and 2x) */
  displayWidth: number;
}

/**
 * A post image through the image optimizer (src/lib/images.ts), lazy by default. If the optimized image
 * fails (e.g. the optimizer's quota is used up), it switches to the original URL.
 */
export function OptimizedImage({ src, displayWidth, loading = 'lazy', decoding = 'async', onError, ...rest }: Props) {
  // The src whose optimized version failed (so a new src gets a fresh try)
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;
  const optimized = failed ? src : optimizedImage(src, displayWidth);
  return (
    <img
      {...rest}
      src={optimized}
      srcSet={failed ? undefined : densitySrcSet(src, displayWidth)}
      loading={loading}
      decoding={decoding}
      onError={(e) => {
        if (!failed && optimized !== src) setFailedSrc(src);
        onError?.(e);
      }}
    />
  );
}
