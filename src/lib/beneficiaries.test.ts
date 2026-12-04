import { describe, expect, it } from 'vitest';
import { isValidAccountName, toBeneficiaries } from './beneficiaries';

describe('toBeneficiaries', () => {
  it('converts percent to basis points, tidies names and sorts by account', () => {
    expect(toBeneficiaries([
      { account: '@Steem-Dev ', percent: '10' },
      { account: 'blaze.apps', percent: 2.5 },
      { account: '', percent: '' },
    ])).toEqual({ beneficiaries: [{ account: 'blaze.apps', weight: 250 }, { account: 'steem-dev', weight: 1000 }] });
  });

  it('allows an empty list', () => {
    expect(toBeneficiaries([{ account: ' ', percent: '' }])).toEqual({ beneficiaries: [] });
  });

  it('rejects invalid input', () => {
    expect(toBeneficiaries([{ account: 'ab', percent: 5 }]).error).toMatch(/valid account/);
    expect(toBeneficiaries([{ account: 'alice', percent: 0 }]).error).toMatch(/between/);
    expect(toBeneficiaries([{ account: 'alice', percent: '' }]).error).toMatch(/between/);
    expect(toBeneficiaries([{ account: 'alice', percent: 1.005 }]).error).toMatch(/two decimals/);
    expect(toBeneficiaries([{ account: 'alice', percent: 60 }, { account: 'bobby', percent: 50 }]).error).toMatch(/100%/);
    expect(toBeneficiaries([{ account: 'alice', percent: 5 }, { account: '@Alice', percent: 5 }]).error).toMatch(/twice/);
    expect(toBeneficiaries([{ account: 'blaze.apps', percent: 5 }], 'blaze.apps').error).toMatch(/yourself/);
  });
});

describe('isValidAccountName', () => {
  it('follows Steem naming rules', () => {
    for (const ok of ['alice', 'blaze.apps', 'steem-dev', 'a1b']) expect(isValidAccountName(ok)).toBe(true);
    for (const bad of ['ab', 'Alice', '1abc', 'abc-', 'a--b', 'abc.de', 'abcdefghijklmnopq']) expect(isValidAccountName(bad)).toBe(false);
  });
});
