import { describe, expect, it } from 'vitest';
import { productCoverage, type ProductAdMembership } from './coverage';

const active: ProductAdMembership = {
  sku: 'SKU-1',
  targeting: 'automatic',
  campaignState: 'enabled',
  adGroupState: 'enabled',
  adState: 'enabled',
};

describe('productCoverage', () => {
  it('requires a complete inventory to distinguish no coverage from unknown', () => {
    expect(productCoverage('SKU-1', [], false)).toBe('unknown');
    expect(productCoverage('SKU-1', [], true)).toBe('neither');
  });

  it('counts enabled product ads by their targeting and ignores paused parents', () => {
    expect(productCoverage('SKU-1', [active, { ...active, targeting: 'manual' }], true)).toBe('both');
    expect(productCoverage('SKU-1', [active, { ...active, targeting: 'manual', adGroupState: 'paused' }], true)).toBe('automatic');
  });

  it('does not report a missing mode when an unresolved association could supply it', () => {
    expect(productCoverage('SKU-1', [active, { ...active, targeting: null }], true)).toBe('unknown');
    expect(productCoverage('SKU-1', [{ ...active, sku: null }], true)).toBe('unknown');
    expect(productCoverage('SKU-1', [{ ...active, adState: null }], true)).toBe('unknown');
  });

  it('can establish both modes despite unrelated uncertainty for the same SKU', () => {
    expect(productCoverage('SKU-1', [active, { ...active, targeting: 'manual' }, { ...active, targeting: null }], true)).toBe('both');
    expect(productCoverage('SKU-1', [active, { ...active, targeting: 'manual' }, { ...active, sku: null }], true)).toBe('both');
    expect(productCoverage('SKU-1', [active, { ...active, sku: null, adState: 'paused' }], true)).toBe('automatic');
  });
});
