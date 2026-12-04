import { describe, expect, it } from 'vitest';
import { contentFooter, stripFooter, withFooter } from './postFooter';

const target = { siteName: 'Blaze Blogs', siteUrl: 'https://www.blazeblogs.com/', author: 'blaze.apps', permlink: 'my-post' };

describe('postFooter', () => {
  it('adds a hidden origin note and a visible link to the content', () => {
    expect(withFooter('Hello world\n\n', target)).toBe(
      'Hello world\n\n[//]: # (This content was originally created on https://www.blazeblogs.com)\n\n---\n' +
        '<sub>View on [Blaze Blogs](https://www.blazeblogs.com/post/blaze.apps/my-post)</sub>',
    );
  });

  it('adds nothing without a site URL', () => {
    expect(contentFooter({ ...target, siteUrl: '' })).toBe('');
    expect(withFooter('Hello', { ...target, siteUrl: '' })).toBe('Hello');
  });

  it('strips its own footer when read back', () => {
    expect(stripFooter(withFooter('Body text', target))).toBe('Body text');
  });

  it('strips footers written by earlier versions', () => {
    expect(
      stripFooter(
        'Body\n\n<!-- This content was originally created on https://www.blazeblogs.com -->\n\n---\n' +
          '<sub>View on [Blaze Blogs](https://www.blazeblogs.com/post/blaze.apps/p)</sub>',
      ),
    ).toBe('Body');
    expect(stripFooter('Body\n\n---\n> *Posted from [Blaze Blogs](https://www.blazeblogs.com)*')).toBe('Body');
    expect(stripFooter('Body\n\n---\n> *This content was created on [#WoX](https://example.com)*')).toBe('Body');
  });

  it('leaves other bodies alone, including a plain horizontal rule', () => {
    expect(stripFooter('Body\n\n---\nMore text')).toBe('Body\n\n---\nMore text');
  });
});
