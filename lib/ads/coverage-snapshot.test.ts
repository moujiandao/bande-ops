import { describe, expect, it } from 'vitest';
import { readCoverageSnapshot, reviewCoverage } from './coverage-snapshot';

const snapshot = {
  status: 'complete',
  synced_at: '2026-12-10T00:00:00Z',
  expires_at: '2026-12-12T00:00:00Z',
  memberships: [{ sku: 'SKU', targeting: 'automatic', adState: 'enabled', campaignState: 'enabled', adGroupState: 'enabled' }],
};
const now = Date.parse('2026-12-11T00:00:00Z');

describe('coverage snapshots', () => {
  it('opens only the missing targeting type, and suppresses gaps for excluded products', () => {
    const current = readCoverageSnapshot(snapshot, now);
    expect(reviewCoverage('SKU', false, current)).toEqual({ coverage: 'automatic', missing: ['manual'] });
    expect(reviewCoverage('SKU', true, current)).toEqual({ coverage: 'automatic', missing: [] });
    expect(reviewCoverage('Other', false, current)).toEqual({ coverage: 'neither', missing: ['automatic', 'manual'] });
  });

  it('shows no gap for absent, incomplete, expired, future-dated or malformed evidence', () => {
    const reads = [
      readCoverageSnapshot(null, now),
      readCoverageSnapshot({ ...snapshot, status: 'incomplete' }, now),
      readCoverageSnapshot({ ...snapshot, memberships: [] }, now),
      readCoverageSnapshot(snapshot, Date.parse(snapshot.expires_at)),
      readCoverageSnapshot(snapshot, Date.parse('2026-12-09T00:00:00Z')),
      readCoverageSnapshot({ ...snapshot, memberships: [{ ...snapshot.memberships[0], targeting: 'bogus' }] }, now),
    ];
    expect(reads.map(row => row.state)).toEqual(['missing', 'incomplete', 'incomplete', 'stale', 'unavailable', 'unavailable']);
    for (const read of reads) expect(reviewCoverage('SKU', false, read)).toEqual({ coverage: 'unknown', missing: [] });
  });

  it('keeps the latest incomplete attempt distinct from the last complete capture', () => {
    const incomplete = { ...snapshot, status: 'incomplete', last_complete_at: '2026-12-09T00:00:00Z' };
    expect(readCoverageSnapshot(incomplete, now)).toEqual({
      state: 'incomplete', attemptAt: snapshot.synced_at, lastCompleteAt: incomplete.last_complete_at,
    });
    expect(readCoverageSnapshot({ ...incomplete, last_complete_at: '2026-12-10T10:00:00Z' }, now))
      .toMatchObject({ state: 'incomplete', lastCompleteAt: undefined });
  });
});
