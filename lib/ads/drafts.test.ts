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
  it('accepts a complete evidence range and rejects partial, impossible or reversed dates', () => {
    const input = form();
    expect(parseDraft(input)).toMatchObject({ evidence_start: null, evidence_end: null });
    input.set('evidence_start', '2026-02-01'); input.set('evidence_end', '2026-02-28');
    expect(parseDraft(input)).toMatchObject({ evidence_start: '2026-02-01', evidence_end: '2026-02-28' });
    for (const [start, end] of [['2026-02-01', ''], ['2026-02-30', '2026-03-01'], ['2026-03-01', '2026-02-01']]) {
      input.set('evidence_start', start); input.set('evidence_end', end);
      expect(() => parseDraft(input)).toThrow('evidence');
    }
  });
  it('requires a short descriptor only when a saved template uses it', () => {
    const input = form();
    expect(parseDraft(input).name_descriptor).toBeNull();
    input.set('ad_group_template', '{sku} {targeting} {descriptor}');
    for (const value of ['', 'x'.repeat(61), 'one\ntwo', 'one\u2028two']) {
      input.set('name_descriptor', value);
      expect(() => parseDraft(input)).toThrow('name descriptor');
    }
    input.set('name_descriptor', '  branded search  ');
    expect(parseDraft(input).name_descriptor).toBe('branded search');
  });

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
  it('retains optional bidding and target details, and rejects unsupported strategies', () => {
    const input = form();
    input.set('bidding_strategy', 'dynamic-down-only');
    input.set('target_notes', 'exact: nursing notes');
    expect(parseDraft(input)).toMatchObject({ bidding_strategy: 'dynamic-down-only', target_notes: 'exact: nursing notes' });
    input.set('bidding_strategy', 'unrecognized');
    expect(() => parseDraft(input)).toThrow('bidding strategy');
  });

  it('validates structured manual targets and normalizes ASINs', () => {
    const input = form();
    input.set('targets', JSON.stringify([{ type: 'exact', value: ' nursing notes ' }, { type: 'asin', value: 'b000test00' }]));
    expect(parseDraft(input).targets).toEqual([{ type: 'exact', value: 'nursing notes' }, { type: 'asin', value: 'B000TEST00' }]);
    input.set('targeting', 'automatic'); expect(() => parseDraft(input)).toThrow('manual targeting');
    input.set('targeting', 'manual'); input.set('targets', JSON.stringify([{ type: 'asin', value: 'bad' }])); expect(() => parseDraft(input)).toThrow('ASIN');
    input.set('targets', JSON.stringify([{ type: 'exact', value: 'notes' }, { type: 'exact', value: 'NOTES' }])); expect(() => parseDraft(input)).toThrow('duplicate');
    input.set('targets', '{'); expect(() => parseDraft(input)).toThrow('Invalid targets');
  });

});
