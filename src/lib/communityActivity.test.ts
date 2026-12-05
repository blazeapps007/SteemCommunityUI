import { describe, expect, it } from 'vitest';
import { groupCommunities, parseSubscriptions } from './communityActivity';

describe('communityActivity', () => {
  it('parses subscriptions, highest role first', () => {
    const subs = parseSubscriptions([
      ['hive-2', 'Beta', 'guest', ''],
      ['hive-1', '', 'mod', 'Helper'],
    ]);
    expect(subs).toEqual([
      { id: 'hive-1', title: 'hive-1', role: 'mod', roleTitle: 'Helper' },
      { id: 'hive-2', title: 'Beta', role: 'guest', roleTitle: '' },
    ]);
  });

  it('groups into run, publish and subscribed, ordered by posts, comments, then latest', () => {
    const subs = parseSubscriptions([
      ['hive-run', 'Run', 'admin', ''],
      ['hive-a', 'A', 'guest', ''],
      ['hive-b', 'B', 'guest', ''],
      ['hive-idle', 'Idle', 'guest', ''],
    ]);
    const at = (d: number) => `2026-01-0${d}T00:00:00Z`;
    const groups = groupCommunities(
      subs,
      [
        { community: 'hive-a', communityTitle: 'A', createdAt: at(1) },
        { community: 'hive-x', communityTitle: 'X', createdAt: at(2) },
        { community: 'hive-x', communityTitle: 'X', createdAt: at(3) },
        { community: null, createdAt: at(4) },
      ],
      [
        { community: 'hive-b', communityTitle: 'B', createdAt: at(5) },
        { community: 'hive-c', communityTitle: 'C', createdAt: at(6) },
        { community: 'hive-c', communityTitle: 'C', createdAt: at(7) },
        { community: 'hive-run', communityTitle: 'Run', createdAt: at(8) },
      ],
    );
    expect(groups.run.map((c) => c.id)).toEqual(['hive-run']);
    expect(groups.publish.map((c) => [c.id, c.posts])).toEqual([['hive-x', 2], ['hive-a', 1]]);
    expect(groups.publish[0].lastActive).toBe(at(3));
    expect(groups.subscribed.map((c) => [c.id, c.comments])).toEqual([['hive-c', 2], ['hive-b', 1], ['hive-idle', 0]]);
  });
});
