import { describe, expect, it } from 'vitest';
import { breakEvenAcos, parseSkuEconomics } from './economics';

describe('SKU economics', () => {
  it('computes break-even ACOS from explicit per-unit cents', () => {
    expect(breakEvenAcos({ price_cents: 2500, landed_cost_cents: 500, amazon_fees_cents: 750, other_cost_cents: 250 })).toBe(0.4);
    expect(breakEvenAcos({ price_cents: 1000, landed_cost_cents: 1100, amazon_fees_cents: 0, other_cost_cents: 0 })).toBe(-0.1);
  });
  it('keeps missing costs and zero selling price unknown', () => {
    expect(breakEvenAcos({ price_cents: 2500, landed_cost_cents: null, amazon_fees_cents: 0, other_cost_cents: 0 })).toBeNull();
    expect(breakEvenAcos({ price_cents: 0, landed_cost_cents: 0, amazon_fees_cents: 0, other_cost_cents: 0 })).toBeNull();
  });
  it('parses decimal inputs into cents and validates ranges', () => {
    const form = new FormData(); form.set('price', '25.01'); form.set('landed_cost', '0'); form.set('amazon_fees', '7.5');
    expect(parseSkuEconomics(form)).toEqual({ price_cents: 2501, landed_cost_cents: 0, amazon_fees_cents: 750, other_cost_cents: null });
    for (const value of ['-1', '0.001', 'Infinity', '1000001']) { form.set('price', value); expect(() => parseSkuEconomics(form)).toThrow(); }
  });
});
