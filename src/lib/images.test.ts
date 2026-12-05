import { afterEach, describe, expect, it, vi } from 'vitest';
import vercelJson from '../../vercel.json';

const CDN = 'https://cdn.steemitimages.com/DQmSrSVojBUmVAT1Ry9cbUdA98VRtRyqG3rwNagPURbhLeS/PQ.jpg';

async function load(setting?: string) {
  vi.resetModules();
  if (setting !== undefined) vi.stubEnv('VITE_IMAGE_OPTIMIZER', setting);
  return import('./images');
}

afterEach(() => vi.unstubAllEnvs());

describe('images', () => {
  it('is off in the dev server and test runs unless asked for', async () => {
    const { optimizedImage } = await load();
    expect(optimizedImage(CDN, 640)).toBe(CDN);
  });

  it('builds /_vercel/image URLs at an allowed width', async () => {
    const { optimizedImage, densitySrcSet, widthSrcSet } = await load('vercel');
    expect(optimizedImage(CDN, 224)).toBe(`/_vercel/image?url=${encodeURIComponent(CDN)}&w=256&q=75`);
    expect(optimizedImage(CDN, 5000)).toContain('&w=1200&');
    expect(densitySrcSet(CDN, 224)).toBe(
      `/_vercel/image?url=${encodeURIComponent(CDN)}&w=256&q=75 1x, /_vercel/image?url=${encodeURIComponent(CDN)}&w=640&q=75 2x`,
    );
    expect(widthSrcSet(CDN, [640, 700, 828])).toMatch(/ 640w, .* 828w$/);
  });

  it('leaves other hosts, GIFs, avatars, http and data URLs alone', async () => {
    const { optimizedImage } = await load('vercel');
    for (const url of [
      'https://earthquake.alaska.edu/x.png',
      'https://cdn.steemitimages.com/DQmX/anim.gif',
      'https://steemitimages.com/u/blaze.apps/avatar',
      'http://cdn.steemitimages.com/DQmX/a.jpg',
      'data:image/png;base64,AAAA',
    ]) {
      expect(optimizedImage(url, 640)).toBe(url);
    }
  });

  it('matches vercel.json (sizes, quality, hosts)', async () => {
    const { IMAGE_SIZES, OPTIMIZED_HOSTS } = await load('vercel');
    expect(vercelJson.images.sizes).toEqual([...IMAGE_SIZES]);
    expect(vercelJson.images.qualities).toEqual([75]);
    expect(new Set(vercelJson.images.remotePatterns.map((p) => p.hostname))).toEqual(OPTIMIZED_HOSTS);
  });
});
