import { describe, expect, it } from 'vitest';
import { productCoverage } from './coverage';
import { linkProductAds, type MembershipSources } from './membership';

// Internal normalized rows. The Amazon response parser needs captured data.
const normalized: MembershipSources = {
  campaigns: [{ id: 'campaign', state: 'enabled', targeting: 'automatic' }],
  groups: [{ id: 'group', campaignId: 'campaign', state: 'enabled' }],
  ads: [{ id: 'ad', campaignId: 'campaign', groupId: 'group', state: 'enabled', sku: null, asin: 'asin-a' }],
  catalog: [{ sku: 'one', asin: 'asin-a' }, { sku: 'two', asin: 'asin-b' }],
  catalogCoversSellerSkus: true,
};

describe('linkProductAds', () => {
  it('uses the explicit SKU even when multiple products share its ASIN', () => {
    const ads = [{ ...normalized.ads[0], sku: 'one' }];
    const catalog = [...normalized.catalog, { sku: 'variant', asin: 'asin-a' }];
    const linked = linkProductAds({ ...normalized, ads, catalog })!;
    expect(productCoverage('one', linked, true)).toBe('automatic');
    expect(productCoverage('variant', linked, true)).toBe('neither');
  });

  it('only uses an ASIN when the complete catalog identifies one SKU', () => {
    const linked = linkProductAds(normalized)!;
    expect(productCoverage('one', linked, true)).toBe('automatic');
    const catalog = [...normalized.catalog, { sku: 'variant', asin: 'asin-a' }];
    for (const result of [
      linkProductAds({ ...normalized, catalog }),
      linkProductAds({ ...normalized, catalogCoversSellerSkus: false }),
      linkProductAds({ ...normalized, catalog: [{ sku: 'one', asin: 'asin-a' }, { sku: 'two', asin: null }] }),
      linkProductAds({ ...normalized, catalog: [{ sku: 'one', asin: 'asin-a' }, { sku: 'one', asin: 'asin-b' }] }),
    ]) {
      expect(productCoverage('one', result!, true)).toBe('unknown');
    }
  });

  it('keeps a conflicting SKU and ASIN unknown rather than assigning the ad to either SKU', () => {
    const linked = linkProductAds({ ...normalized, ads: [{ ...normalized.ads[0], sku: 'two' }] })!;
    expect(productCoverage('one', linked, true)).toBe('unknown');
    expect(productCoverage('two', linked, true)).toBe('unknown');
  });

  it('keeps a mismatched parent unknown even when that ad group is paused', () => {
    const groups = [{ id: 'group', campaignId: 'other', state: 'paused' as const }];
    const linked = linkProductAds({ ...normalized, groups })!;
    expect(productCoverage('one', linked, true)).toBe('unknown');
  });

  it('rejects a repeated product-ad ID and never picks a duplicate campaign row', () => {
    expect(linkProductAds({ ...normalized, ads: [...normalized.ads, normalized.ads[0]] })).toBeNull();
    const linked = linkProductAds({ ...normalized, campaigns: [...normalized.campaigns, normalized.campaigns[0]] })!;
    expect(productCoverage('one', linked, true)).toBe('unknown');
  });
});
