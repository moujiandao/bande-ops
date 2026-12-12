import { describe, expect, it } from 'vitest';
import { reconcileAdsSample, type AdsSample, type AdsSampleSelection } from './reconcile-sample';

// Internal normalized evidence, not an Amazon or Seller Central response fixture.
const scope = {
  profileId: 'us-seller', marketplaceId: 'ATVPDKIKX0DER', startDate: '2026-11-20', endDate: '2026-11-30',
  currency: 'USD', attributionBasis: '7-day click', reportTimezone: 'America/Los_Angeles',
};
const selection: AdsSampleSelection = {
  scope, membershipStart: '2026-12-10T19:00:00Z', membershipEnd: '2026-12-10T20:00:00Z',
  reportMatureAfter: '2026-12-08T08:00:00Z', skus: ['one', 'two', 'three'],
};
const api: AdsSample = {
  source: 'ads-api', scope, membershipObservedAt: '2026-12-10T19:20:00Z', membershipComplete: true, reportComplete: true,
  reportGeneratedAt: '2026-12-10T08:00:00Z',
  membership: [
    { adId: 'a', sku: 'one', campaignId: 'shared', adGroupId: 'group', state: 'enabled' },
    { adId: 'b', sku: 'one', campaignId: 'shared', adGroupId: 'group', state: 'paused' },
    { adId: 'c', sku: 'two', campaignId: 'shared', adGroupId: 'group', state: 'enabled' },
  ],
  campaigns: [{ campaignId: 'shared', state: 'enabled' }],
  totals: [
    { sku: 'one', spendCents: 1200, attributedSalesCents: 3300 },
    { sku: 'two', spendCents: 500, attributedSalesCents: 0 },
    { sku: 'three', spendCents: 0, attributedSalesCents: 0 },
  ],
};
const seller: AdsSample = { ...api, source: 'seller-central', membershipObservedAt: '2026-12-10T19:30:00Z' };

describe('release sample reconciliation', () => {
  it('recognizes multiple ads, shared campaign state, verified absence and explicit zero sales', () => {
    expect(reconcileAdsSample(selection, api, seller)).toEqual({
      status: 'matched', matchedAds: 3, matchedCampaigns: 1, matchedMetrics: 6, matchedAbsences: 1, findings: [],
    });
  });

  it('reports different membership, campaign state and cents as mismatches', () => {
    const result = reconcileAdsSample(selection, api, {
      ...seller,
      membership: seller.membership.slice(0, 2),
      campaigns: [{ campaignId: 'shared', state: 'paused' }],
      totals: seller.totals.map(row => row.sku === 'two' ? { ...row, attributedSalesCents: 99 } : row),
    });
    expect(result.status).toBe('mismatch');
    expect(result.findings).toEqual([
      expect.objectContaining({ check: 'membership', key: 'c' }),
      expect.objectContaining({ check: 'campaign state', key: 'shared' }),
      expect.objectContaining({ check: 'attributed sales', key: 'two', apiCents: 0, sellerCentralCents: 99 }),
    ]);
  });

  it('keeps missing values, missing captures and unresolved ad identities unverified', () => {
    const result = reconcileAdsSample(selection, api, {
      ...seller, membership: [...seller.membership, { ...seller.membership[0], adId: 'unlinked', sku: null }],
      totals: seller.totals.filter(row => row.sku !== 'two'),
    });
    expect(result).toMatchObject({
      status: 'unverified', matchedAds: 0, matchedAbsences: 0, matchedMetrics: 4,
      findings: [
        { check: 'membership', status: 'unverified' }, { check: 'spend', key: 'two', status: 'unverified' },
        { check: 'attributed sales', key: 'two', status: 'unverified' },
      ],
    });
  });

  it.each([
    { scope: { ...scope, profileId: 'other' } },
    { scope: { ...scope, endDate: '2026-12-01' } },
    { scope: { ...scope, attributionBasis: '14-day click' } },
    { scope: { ...scope, reportTimezone: 'UTC' } },
  ])('refuses to compare different scopes (%j)', patch => {
    expect(reconcileAdsSample(selection, api, { ...seller, ...patch })).toMatchObject({
      status: 'unverified', matchedMetrics: 0, findings: [{ check: 'scope' }],
    });
  });

  it('does not compare campaign or membership extracted outside the agreed interval', () => {
    expect(reconcileAdsSample(selection, api, { ...seller, membershipObservedAt: '2026-12-11T19:30:00Z' })).toMatchObject({
      status: 'unverified', matchedAds: 0, matchedCampaigns: 0, findings: [{ check: 'membership' }],
    });
  });

  it('keeps matching report totals unverified until both pulls follow the attribution cutoff', () => {
    expect(reconcileAdsSample(selection, api, { ...seller, reportGeneratedAt: '2026-12-07T08:00:00Z' })).toMatchObject({
      status: 'unverified', matchedCampaigns: 1, matchedMetrics: 0,
      findings: [{ check: 'spend', status: 'unverified' }, { check: 'attributed sales', status: 'unverified' }],
    });
  });

  it('requires the US marketplace even when the two sources agree', () => {
    const other = { ...scope, marketplaceId: 'OTHER' };
    expect(reconcileAdsSample({ ...selection, scope: other }, { ...api, scope: other }, { ...seller, scope: other })).toMatchObject({
      status: 'unverified', matchedAds: 0, matchedMetrics: 0, findings: [{ check: 'scope' }],
    });
  });
});
