import { describe, expect, it } from 'vitest';
import { parseThresholds } from './thresholds';

describe('Ads review thresholds', () => {
  it('leaves unset thresholds unknown and preserves valid zero', () => {
    const form = new FormData(); form.set('min_waste_spend', '0');
    expect(parseThresholds(form)).toEqual({ min_waste_spend: 0, min_waste_clicks: null, min_out_of_budget_days: null });
  });
  it('validates units and ranges', () => {
    for (const [field, value] of [['min_waste_spend','0.001'], ['min_waste_clicks','1.5'], ['min_out_of_budget_days','0'], ['min_out_of_budget_days','366'], ['min_waste_spend','Infinity']]) {
      const form = new FormData(); form.set(field, value); expect(() => parseThresholds(form)).toThrow();
    }
  });
});
