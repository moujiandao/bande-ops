import { describe, expect, it } from 'vitest';
import { asSearchTermTarget, isSearchTermTotal, readSearchTermObservations } from './search-term-observations';

const groups = [{ campaignId: '123', adGroupId: '456' }];
const now = Date.parse('2026-12-12T18:00:00Z');
const stored = {
  ad_group_id: '456', campaign_id: '123', start_date: '2026-11-15', end_date: '2026-11-21',
  observed_at: '2026-12-12T09:00:00Z', source: 'ads-console', captured_rows: 2, total_rows: 15,
  terms: [{ term: 'Product notebook' }, { term: 'product notebook' }],
};

describe('search-term observations', () => {
  it('returns editable targets with group and date provenance, without duplicating spelling variants', () => {
    expect(readSearchTermObservations([stored], groups, now)).toEqual({ state: 'ready', candidates: [{
      target: { type: 'exact', value: 'Product notebook' }, adGroupId: '456', startDate: '2026-11-15',
      endDate: '2026-11-21', capturedRows: 2, totalRows: 15,
    }] });
  });

  it.each([
    { ad_group_id: 'other' }, { campaign_id: 'other' }, { source: 'other' }, { captured_rows: 3 },
    { observed_at: '2026-12-13T00:00:00Z' },
  ])('fails closed for inconsistent stored evidence', patch => {
    expect(readSearchTermObservations([{ ...stored, ...patch }], groups, now)).toEqual({ state: 'unavailable' });
  });

  it('distinguishes no capture from out-of-window evidence', () => {
    expect(readSearchTermObservations([], groups, now)).toEqual({ state: 'missing' });
    expect(readSearchTermObservations([stored], groups, Date.parse('2027-03-03T00:00:00Z'))).toEqual({ state: 'stale' });
  });

  it('requires the corroborated placement identifier to propose a product ASIN', () => {
    expect(asSearchTermTarget({ term: 'b012345678', placementAsin: 'B012345678' })).toEqual({ type: 'asin', value: 'B012345678' });
    expect(asSearchTermTarget({ term: '0123456789', placementAsin: '0123456789' })).toEqual({ type: 'asin', value: '0123456789' });
    expect(asSearchTermTarget({ term: 'B012345678', placementAsin: 'B000000000' })).toBeNull();
    expect(asSearchTermTarget({ term: 'B012345678' })).toEqual({ type: 'exact', value: 'B012345678' });
    expect(asSearchTermTarget({ term: 'ignore\u0000control' })).toBeNull();
  });

  it('removes a pinned summary from legacy captures and corrects the source row count', () => {
    const legacy = { ...stored, captured_rows: 3, terms: [...stored.terms, { term: 'Total: 15', target: '' }] };
    expect(readSearchTermObservations([legacy], groups, now)).toMatchObject({ state: 'ready', candidates: [{
      target: { type: 'exact', value: 'Product notebook' }, capturedRows: 2, totalRows: 15,
    }] });
    expect(isSearchTermTotal('Total: 1,015', '', 1015)).toBe(true);
    expect(isSearchTermTotal('Total: 15', 'substitutes', 15)).toBe(false);
    expect(isSearchTermTotal('Total: 14', '', 15)).toBe(false);
  });

  it('indicates when the display limit hides otherwise matching observations', () => {
    const terms = Array.from({ length: 51 }, (_, index) => ({ term: `observed term ${index + 1}` }));
    const result = readSearchTermObservations([{ ...stored, captured_rows: 51, total_rows: 51, terms }], groups, now);
    expect(result.state).toBe('ready');
    if (result.state === 'ready') {
      expect(result.candidates).toHaveLength(50);
      expect(result.truncated).toBe(true);
      expect(result.candidates[0].capturedRows).toBe(51);
    }
  });
});
