import { describe, expect, it } from 'vitest';
import { buildEdit, postPlacement, toEditable } from './postEdit';
import { withFooter } from './postFooter';

const SITE = { siteName: 'Blaze Blogs', siteUrl: 'https://www.blazeblogs.com' };

describe('postEdit', () => {
  it('reads a stored post, splitting off the footer', () => {
    const stored = withFooter('Hello world', { ...SITE, author: 'blaze.apps', permlink: 'hello' });
    const c = toEditable({
      author: 'blaze.apps', permlink: 'hello', parent_author: '', parent_permlink: 'steem', title: 'Hello',
      body: stored, json_metadata: '{"tags":["steem","svm"],"app":"blazeui/1.0","canonical_url":"https://x/post/a/b"}', depth: 0,
    });
    expect(c.body).toBe('Hello world');
    expect(c.body + c.footer).toBe(stored);
    expect(c.meta.app).toBe('blazeui/1.0');
    expect(postPlacement(c)).toEqual({ community: null, category: 'steem', tags: ['steem', 'svm'] });
  });

  it('edits a blog post: same parent, category first, metadata kept, footer rewritten', () => {
    const c = toEditable({
      author: 'blaze.apps', permlink: 'hello', parent_author: '', parent_permlink: 'steem', title: 'Hello',
      body: withFooter('Old', { ...SITE, author: 'blaze.apps', permlink: 'hello' }),
      json_metadata: '{"tags":["steem"],"app":"blazeui/1.0","canonical_url":"https://x"}', depth: 0,
    });
    const op = buildEdit(c, { title: ' New title ', body: 'New ![](https://cdn.steemitimages.com/a.png)\n', tags: ['svm', 'STEEM'] }, SITE);
    expect(op).toMatchObject({ parentAuthor: '', parentPermlink: 'steem', author: 'blaze.apps', permlink: 'hello', title: 'New title' });
    expect(op.body).toBe(withFooter('New ![](https://cdn.steemitimages.com/a.png)', { ...SITE, author: 'blaze.apps', permlink: 'hello' }));
    expect(JSON.parse(op.jsonMetadata)).toEqual({
      tags: ['steem', 'svm'], app: 'blazeui/1.0', canonical_url: 'https://x', image: ['https://cdn.steemitimages.com/a.png'],
    });
  });

  it('keeps a community post in its community, listed first', () => {
    const c = toEditable({
      author: 'blaze.apps', permlink: 'p', parent_author: '', parent_permlink: 'hive-151113', title: 'T',
      body: 'Text', json_metadata: { tags: ['hive-151113', 'svm', 'steem'] }, depth: 0,
    });
    expect(postPlacement(c)).toEqual({ community: 'hive-151113', category: 'hive-151113', tags: ['svm', 'steem'] });
    const op = buildEdit(c, { body: 'Text 2', tags: ['steem'] }, SITE);
    expect(op.parentPermlink).toBe('hive-151113');
    expect(op.body).toBe('Text 2'); // had no footer, gets none
    expect(JSON.parse(op.jsonMetadata).tags).toEqual(['hive-151113', 'steem']);
  });

  it('edits a comment: body only, parent and empty title unchanged', () => {
    const c = toEditable({
      author: 'visitor', permlink: 're-x', parent_author: 'blaze.apps', parent_permlink: 'hello', title: '',
      body: 'Nice', json_metadata: '{"app":"blazeui/1.0"}', depth: 1,
    });
    const op = buildEdit(c, { body: 'Nice post!' }, SITE);
    expect(op).toEqual({
      parentAuthor: 'blaze.apps', parentPermlink: 'hello', author: 'visitor', permlink: 're-x', title: '',
      body: 'Nice post!', jsonMetadata: '{"app":"blazeui/1.0"}',
    });
  });
});
