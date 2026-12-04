import { describe, expect, it } from 'vitest';
import { serializeCommentOptionsOp } from './steem.broadcast';

describe('serializeCommentOptionsOp', () => {
  it('matches dsteem byte for byte (asset as int64 + precision + symbol, beneficiaries extension)', () => {
    const bytes = serializeCommentOptionsOp('blaze.apps', 'my-post', '1000000.000 SBD', 10000, true, true, [
      [0, { beneficiaries: [{ account: 'alice', weight: 1000 }, { account: 'bob', weight: 250 }] }],
    ]);
    // dsteem 0.11.3: Types.Operation(buf, ['comment_options', { … same values … }])
    expect(Buffer.from(bytes).toString('hex')).toBe(
      '130a626c617a652e61707073076d792d706f737400ca9a3b0000000003534244000000001027010101000205616c696365e80303626f62fa00',
    );
  });
});
