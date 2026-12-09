import { describe, expect, it } from 'vitest';
import { productReview, type ProductReviewInput } from './product-review';

const input: ProductReviewInput = {
  sku: 'SKU', excluded: false, membershipComplete: true, membershipFresh: true,
  membership: [{ sku: 'SKU', targeting: 'automatic', campaignState: 'enabled', adGroupState: 'enabled', adState: 'enabled' }],
  report: { marketplaceId: 'US', profileId: 'P', currency: 'USD', attributionBasis: '7-day', startDate: '2026-01-01', endDate: '2026-01-31', complete: true },
  performance: [{ sku: 'SKU', marketplaceId: 'US', profileId: 'P', currency: 'USD', attributionBasis: '7-day', date: '2026-01-01', adId: 'A', costCents: 2000, salesCents: 0, promotedSalesCents: 0, clicks: 12, purchases: 0 }],
  reportFresh: true, reportMature: true, active: true,
  thresholds: { minWasteSpend: 15, minWasteClicks: 12, targetAcos: 0.3, minOutOfBudgetDays: 2 },
};

describe('product review', () => {
  it('combines SKU coverage and product-grain mature spend', () => {
    const review = productReview(input);
    expect(review.coverage).toBe('automatic');
    expect(review.performance.costCents).toBe(2000);
    expect(review.signals).toEqual(['waste-review']);
  });
  it('does not claim zero or recommend on incomplete and missing reports', () => {
    expect(productReview({ ...input, report: { ...input.report, complete: false } }).performance.costCents).toBeNull();
    expect(productReview({ ...input, performance: [] }).signals).toEqual([]);
    expect(productReview({ ...input, reportMature: false }).signals).toEqual([]);
    const incomplete = productReview({ ...input, membershipComplete: false });
    expect(incomplete.coverage).toBe('unknown');
    expect(incomplete.signals).toEqual([]);
    const stale = productReview({ ...input, membershipFresh: false });
    expect(stale.coverage).toBe('unknown');
    expect(stale.signals).toEqual([]);
    const provisional = productReview({ ...input, reportMature: false });
    expect(provisional.reportMature).toBe(false);
    expect(provisional.report).toEqual(input.report);
  });
  it('honors exclusions and never allocates a campaign budget to a product', () => {
    expect(productReview({ ...input, excluded: true }).signals).toEqual([]);
    expect(productReview({ ...input, performance: [{ ...input.performance[0], salesCents: 10000, purchases: 2 }] }).signals).not.toContain('budget-review');
  });
});
