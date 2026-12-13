import { describe, expect, it } from 'vitest';
import { normalizeSteemMarkdown } from './steemMarkdown';

const IMG = 'https://cdn.steemitimages.com/DQmax3Xw3Zt5DyPncRRj5G1jD35fRBhWsVVSZ3yDTbx91y7/image.png';

describe('normalizeSteemMarkdown', () => {
  it('puts block tags on their own lines', () => {
    expect(normalizeSteemMarkdown('<center>![a](x.png)</center>')).toBe('<center>\n\n![a](x.png)\n\n</center>');
  });

  it('shows bare image URLs as images, as Steemit does', () => {
    expect(normalizeSteemMarkdown(`<center>${IMG}\n<center>Curated by: adeljose</center>`)).toBe(
      `<center>\n\n![](${IMG})\n<center>\n\nCurated by: adeljose\n\n</center>`,
    );
    expect(normalizeSteemMarkdown(`Look: ${IMG}.`)).toBe(`Look: ![](${IMG}).`);
    expect(normalizeSteemMarkdown('https://x.io/a.JPG?w=2')).toBe('![](https://x.io/a.JPG?w=2)');
  });

  it('leaves image URLs that are already markup alone', () => {
    for (const body of [
      `![pic](${IMG})`,
      `[${IMG}](${IMG})`,
      `<img src="${IMG}">`,
      `<a href='${IMG}'>pic</a>`,
      `<${IMG}>`,
      `\`${IMG}\``,
      '```\n' + IMG + '\n```',
      'https://example.com/page',
      'https://example.com/image.png.html',
    ]) {
      expect(normalizeSteemMarkdown(body)).toBe(body);
    }
  });
});
