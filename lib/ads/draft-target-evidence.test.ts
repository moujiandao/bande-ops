import { describe, expect, it } from 'vitest';
import type { CoverageSnapshot } from './coverage-snapshot';
import { targetGroupsForSku } from './draft-target-evidence';
import type { LinkedProductAd } from './membership';

const ad: LinkedProductAd = {
  sku: 'sku', adId: '123', groupId: '456', campaignId: '789', targeting: 'manual',
  campaignState: 'enabled', adGroupState: 'enabled', adState: 'enabled',
};

function current(memberships: LinkedProductAd[]): CoverageSnapshot {
  return { state: 'current', syncedAt: '2026-12-12T00:00:00Z', memberships };
}

describe('targetGroupsForSku', () => {
  it('uses each enabled group once and omits paused ads and unrelated SKUs', () => {
    const snapshot = current([ad, { ...ad, adId: '124' }, { ...ad, groupId: '458', adState: 'paused' },
      { ...ad, sku: 'other', groupId: '459' }]);
    expect(targetGroupsForSku('sku', snapshot)).toEqual([{ adGroupId: '456', campaignId: '789' }]);
    expect(targetGroupsForSku('absent', snapshot)).toEqual([]);
  });

  it('keeps incomplete, stale and possibly matching unresolved membership unknown', () => {
    expect(targetGroupsForSku('sku', { state: 'incomplete' })).toBeNull();
    expect(targetGroupsForSku('sku', { state: 'stale' })).toBeNull();
    expect(targetGroupsForSku('sku', current([ad, { ...ad, sku: null }]))).toBeNull();
    expect(targetGroupsForSku('sku', current([ad, { ...ad, adGroupState: null }]))).toBeNull();
    expect(targetGroupsForSku('sku', current([ad, { ...ad, campaignId: '790' }]))).toBeNull();
  });
});
