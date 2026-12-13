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
      target: { type: 'exact', value: 'Product notebook' }, source: 'ads-console', adGroupId: '456', startDate: '2026-11-15',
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

  it('ranks by aggregated purchases, attributed sales and then lower spend within the latest group window', () => {
    const terms = [
      { term: 'A', performance: { purchases: 1, salesCents: 1200, spendCents: 400 } },
      { term: 'B', performance: { purchases: 2, salesCents: 2800, spendCents: 600 } },
      { term: 'a', performance: { purchases: 1, salesCents: 1600, spendCents: 100 } },
      { term: 'C', performance: { purchases: 2, salesCents: 2900, spendCents: 900 } },
    ];
    const current = { ...stored, captured_rows: 4, total_rows: 4, terms,
      performance_totals: { purchases: 6, salesCents: 8500, spendCents: 2000 } };
    const older = { ...stored, start_date: '2026-11-01', end_date: '2026-11-07',
      terms: [{ term: 'Ignore older' }, { term: 'Ignore older too' }] };
    const result = readSearchTermObservations([current, older], groups, now);

    expect(result.state).toBe('ready');
    if (result.state === 'ready') {
      expect(result.candidates.map(item => item.target.value)).toEqual(['C', 'A', 'B']);
      expect(result.candidates[1].performance).toEqual({ purchases: 2, salesCents: 2800, spendCents: 500 });
    }
  });

  it('exposes the API source only with complete verified ranking metrics', () => {
    const terms = [{ term: 'API term', performance: { purchases: 1, salesCents: 100, spendCents: 20 } }];
    const snapshot = { ...stored, source: 'ads-api', terms, captured_rows: 1, total_rows: 1 };
    expect(readSearchTermObservations([snapshot], groups, now)).toEqual({ state: 'unavailable' });
    expect(readSearchTermObservations([{
      ...snapshot, performance_totals: terms[0].performance,
    }], groups, now)).toMatchObject({ state: 'ready', candidates: [{ source: 'ads-api', performance: terms[0].performance }] });
  });

  it('keeps partial or mismatched performance out of candidate evidence', () => {
    const terms = [
      { term: 'A', performance: { purchases: 0, salesCents: 0, spendCents: 0 } },
      { term: 'B', performance: { purchases: 2, salesCents: 1000, spendCents: 120 } },
    ];
    const capture = { ...stored, captured_rows: 2, terms };
    const totals = { purchases: 2, salesCents: 1000, spendCents: 120 };
    for (const snapshot of [
      { ...capture, total_rows: 3, performance_totals: totals },
      { ...capture, total_rows: 2, performance_totals: { ...totals, spendCents: 121 } },
      { ...capture, total_rows: 2, performance_totals: null },
    ]) {
      const outcome = readSearchTermObservations([snapshot], groups, now);
      expect(outcome.state).toBe('ready');
      if (outcome.state === 'ready') expect(outcome.candidates.map(item => item.performance)).toEqual([undefined, undefined]);
    }
    const exact = readSearchTermObservations([{ ...capture, total_rows: 2, performance_totals: totals }], groups, now);
    expect(exact.state === 'ready' && exact.candidates[1].performance).toEqual({ purchases: 0, salesCents: 0, spendCents: 0 });
  });

});
