import { describe, expect, it } from 'vitest';
import { productPerformance, type ProductDay } from './product-performance';

const observation: ProductDay = { sku: 'A', marketplaceId: 'US', profileId: 'P', attributionBasis: '7-day', currency: 'USD', adId: 'ad-1', date: '2026-01-01', costCents: 100, salesCents: 500, promotedSalesCents: 400, clicks: 2, purchases: 1 };

const scope = { marketplaceId: 'US', profileId: 'P', attributionBasis: '7-day', currency: 'USD', startDate: '2026-01-01', endDate: '2026-01-31', complete: true };

describe('product performance', () => {
  it('sums product-grain observations without allocating a shared campaign budget', () => {
    const rows = [observation, { ...observation, adId: 'ad-2', costCents: 200 }, { ...observation, sku: 'B', adId: 'ad-3', costCents: 900 }];
    expect(productPerformance('A', rows, scope)).toEqual({ costCents: 300, salesCents: 1000, promotedSalesCents: 800, clicks: 4, purchases: 2, acos: 0.3 });
  });
  it('distinguishes a complete report with no rows from incomplete evidence', () => {
    expect(productPerformance('A', [], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, costCents: 0, salesCents: 0, promotedSalesCents: 0, clicks: 0, purchases: 0 }], scope).costCents).toBe(0);
    expect(productPerformance('A', [], { ...scope, complete: false }).costCents).toBeNull();
  });
  it('does not double count duplicate reports or fold unknown values into totals', () => {
    expect(productPerformance('A', [observation, observation], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, date: '2026-02-30' }], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, date: '2026-02-01' }], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, profileId: 'other' }], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, attributionBasis: '1-day' }], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, currency: 'CAD' }], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, clicks: null }], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, costCents: -1 }], scope).costCents).toBeNull();
    expect(productPerformance('A', [{ ...observation, costCents: Number.MAX_SAFE_INTEGER }, { ...observation, adId: 'ad-2' }], scope).costCents).toBeNull();
  });
  it('keeps same-SKU sales separate from total sales and unknown when any row is missing', () => {
    const second = { ...observation, adId: 'ad-2', salesCents: 300, promotedSalesCents: 100 };
    expect(productPerformance('A', [observation, second], scope)).toMatchObject({ salesCents: 800, promotedSalesCents: 500 });
    expect(productPerformance('A', [observation, { ...second, promotedSalesCents: null }], scope)).toMatchObject({ salesCents: 800, promotedSalesCents: null });
    expect(productPerformance('A', [{ ...observation, promotedSalesCents: 600 }], scope)).toMatchObject({ salesCents: 500, promotedSalesCents: null });
  });

});
