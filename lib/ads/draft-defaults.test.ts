import { describe, expect, it } from 'vitest';
import { parseDraftDefaults } from './draft-defaults';

describe('draft defaults', () => {
  it('keeps unset defaults unknown and accepts valid values', () => {
    const form = new FormData();
    expect(parseDraftDefaults(form)).toEqual({ bidding_strategy: null, daily_budget: null, default_bid: null });
    form.set('bidding_strategy', 'fixed'); form.set('daily_budget', '12.50'); form.set('default_bid', '0.75');
    expect(parseDraftDefaults(form)).toEqual({ bidding_strategy: 'fixed', daily_budget: 12.5, default_bid: 0.75 });
  });
  it('rejects unknown strategies and invalid monetary amounts', () => {
    for (const [key, value] of [['bidding_strategy', 'other'], ['daily_budget', '0'], ['default_bid', '0.001'], ['daily_budget', 'Infinity']]) {
      const form = new FormData(); form.set(key, value); expect(() => parseDraftDefaults(form)).toThrow();
    }
  });
});
