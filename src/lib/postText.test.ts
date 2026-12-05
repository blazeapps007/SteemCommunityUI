import { describe, expect, it } from 'vitest';
import { excerpt, firstImage, shortPath, shortTitle, slugify } from './postText';
import { relatedPosts } from './related';

describe('slugify', () => {
  it('keeps latin letters and digits, joined by hyphens', () => {
    expect(slugify('Quick Takeaways From Quantum-Proofing STEEM!')).toBe('quick-takeaways-from-quantum-proofing-steem');
    expect(slugify("Steem's  Café — v2.0")).toBe('steems-cafe-v2-0');
  });
  it('cuts long titles at a hyphen', () => {
    const slug = slugify('Quick Takeaways From Quantum-Proofing STEEM and Preparing SteemVM for the Post-Quantum Era');
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug).toBe('quick-takeaways-from-quantum-proofing-steem-and-preparing');
  });
  it('is empty for titles with nothing usable', () => {
    expect(slugify('日本語のタイトル')).toBe('');
  });
});

describe('shortPath', () => {
  it('adds the slug when there is one', () => {
    expect(shortPath(114396335, 'Hello World')).toBe('/p/114396335/hello-world');
    expect(shortPath(1, '日本語')).toBe('/p/1');
  });
});

describe('excerpt / shortTitle', () => {
  it('strips markdown and html and cuts at a word', () => {
    const body = '# Title\n\n<center>![img](https://x/y.png)</center>\n\nSome **bold** text and a [link](https://a.b) here. '.repeat(10);
    const ex = excerpt(body, 50);
    expect(ex.endsWith('…')).toBe(true);
    expect(ex).not.toMatch(/[#*<>[\]]/);
    expect(ex.length).toBeLessThanOrEqual(51);
  });
  it('titles untitled posts from their text', () => {
    expect(shortTitle('Just a short spark')).toBe('Just a short spark');
    expect(shortTitle('')).toBe('Untitled');
  });
});

describe('firstImage', () => {
  it('prefers json_metadata.image, else the first image in the body', () => {
    expect(firstImage('![a](https://x/b.jpg)', { image: ['https://m/c.png'] })).toBe('https://m/c.png');
    expect(firstImage('see https://x/b.JPG?w=1 and more')).toBe('https://x/b.JPG?w=1');
    expect(firstImage('no images')).toBeNull();
  });
});

describe('relatedPosts', () => {
  const all = [
    { permlink: 'a', tags: ['steem', 'dev'], created: '2026-01-01' },
    { permlink: 'b', tags: ['steem'], created: '2026-03-01' },
    { permlink: 'c', tags: ['steem', 'dev'], created: '2026-02-01' },
    { permlink: 'd', tags: ['food'], created: '2026-04-01' },
  ];
  it('ranks by shared topics, then newest, and skips the post itself and unrelated ones', () => {
    expect(relatedPosts(all, { permlink: 'a', tags: ['steem', 'dev'] }).map((p) => p.permlink)).toEqual(['c', 'b']);
  });
});
