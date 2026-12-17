import { describe, it, expect } from 'vitest';
import { upsertRecent, pieceKey, ago, MAX_RECENT } from './pieceStore.js';

describe('pieceStore', () => {
  it('puts the newest piece first and drops its older entry', () => {
    const list = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
    expect(upsertRecent(list, { key: 'b', name: 'B' }).map((e) => e.key)).toEqual(['b', 'a', 'c']);
  });

  it('keeps at most MAX_RECENT pieces', () => {
    let list = [];
    for (let i = 0; i < MAX_RECENT + 3; i++) list = upsertRecent(list, { key: 'k' + i });
    expect(list).toHaveLength(MAX_RECENT);
    expect(list[0].key).toBe('k' + (MAX_RECENT + 2));
  });

  it('tolerates a missing or corrupt list', () => {
    expect(upsertRecent(null, { key: 'x' })).toEqual([{ key: 'x' }]);
    expect(upsertRecent([null, { key: 'y' }], { key: 'x' }).map((e) => e.key)).toEqual(['x', 'y']);
  });

  it('keys by hash, falling back to name and size', () => {
    expect(pieceKey('abc', 'f.pdf', 10)).toBe('abc');
    expect(pieceKey(null, 'f.pdf', 10)).toBe('file:f.pdf:10');
  });

  it('describes how long ago', () => {
    const now = 1_000_000_000;
    expect(ago(now - 5_000, now)).toBe('just now');
    expect(ago(now - 3 * 60_000, now)).toBe('3 minutes ago');
    expect(ago(now - 26 * 3_600_000, now)).toBe('yesterday');
  });
});
