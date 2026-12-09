import { describe, expect, it } from 'vitest';
import { parseDraft } from './drafts';

function form(): FormData {
  const value = new FormData();
  value.set('sku', 'SKU-1');
  value.set('targeting', 'manual');
  value.set('campaign_name', 'SKU-1 - manual');
  value.set('ad_group_name', 'SKU-1');
  value.set('daily_budget', '12.50');
  value.set('default_bid', '');
  value.set('notes', 'Review search terms');
  return value;
}

describe('campaign draft input', () => {
  it('preserves optional amounts as unknown and parses entered currency', () => {
    expect(parseDraft(form())).toMatchObject({ daily_budget: 12.5, default_bid: null });
  });
  it('rejects invalid targeting, missing names, and malformed amounts', () => {
    for (const [field, value] of [
      ['targeting', 'broad'], ['campaign_name', ' '], ['daily_budget', '-1'],
      ['daily_budget', '1.001'], ['default_bid', 'Infinity'],
    ]) {
      const input = form();
      input.set(field, value);
      expect(() => parseDraft(input)).toThrow();
    }
  });
});
