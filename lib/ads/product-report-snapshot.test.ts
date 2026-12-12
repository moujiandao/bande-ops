import { describe, expect, it } from 'vitest';
import { readProductReport } from './product-report-snapshot';
import { productPerformance } from './product-performance';

const expected = { marketplaceId: 'US', profileId: 'test' };
const row = {
  ...expected, sku: 'SKU', adId: 'ad', date: '2026-11-30', currency: 'USD', attributionBasis: '7-day click',
  costCents: 500, salesCents: 0, promotedSalesCents: 0, clicks: 19, purchases: 0,
};
const snapshot = {
  marketplace_id: 'US', profile_id: 'test', status: 'complete', currency: 'USD', attribution_basis: '7-day click',
  start_date: '2026-11-24', end_date: '2026-11-30', synced_at: '2026-12-08T08:00:00Z',
  window_closed_at: '2026-12-01T08:00:00Z',
  expires_at: '2026-12-12T00:00:00Z', mature_after: '2026-12-08T08:00:00Z', observations: [row],
};
const now = Date.parse('2026-12-10T00:00:00Z');

describe('product report snapshots', () => {
  it('groups days by SKU and preserves reported zeros while absent SKUs remain unknown', () => {
    const report = readProductReport(snapshot, expected, now);
    expect(report.state).toBe('current');
    if (!('scope' in report)) throw new Error('Expected report scope');
    expect(productPerformance('SKU', report.daysBySku.get('SKU') ?? [], report.scope)).toMatchObject({ salesCents: 0, purchases: 0 });
    expect(productPerformance('Absent', report.daysBySku.get('Absent') ?? [], report.scope).salesCents).toBeNull();
  });

  it('keeps a report pulled early provisional even after the attribution window has elapsed', () => {
    const report = { ...snapshot, synced_at: '2026-12-02T00:00:00Z' };
    expect(readProductReport(report, expected, now)).toMatchObject({ state: 'provisional', mature: false });
    expect(readProductReport(report, expected, Date.parse(report.expires_at))).toMatchObject({ state: 'stale', mature: false });
  });

  it('rejects partial and mixed-scope snapshots, including duplicate ad-days across SKUs', () => {
    expect(readProductReport({ ...snapshot, status: 'incomplete' }, expected, now).state).toBe('incomplete');
    expect(readProductReport({ ...snapshot, observations: [] }, expected, now).state).toBe('incomplete');
    expect(readProductReport({ ...snapshot, profile_id: 'other' }, expected, now).state).toBe('unavailable');
    expect(readProductReport({ ...snapshot, observations: [{ ...row, currency: 'CAD' }] }, expected, now).state).toBe('unavailable');
    expect(readProductReport({ ...snapshot, observations: [row, { ...row, sku: 'Other' }] }, expected, now).state).toBe('unavailable');
  });

  it('rejects a report collected before the last reporting day closed', () => {
    expect(readProductReport({ ...snapshot, synced_at: '2026-12-01T00:01:00Z' }, expected, now).state).toBe('unavailable');
    expect(readProductReport({ ...snapshot, window_closed_at: '2026-11-30T00:00:00Z' }, expected, now).state).toBe('unavailable');
  });

  it('offers historical metrics after an incomplete attempt with a retained completed report', () => {
    const report = readProductReport({
      ...snapshot, status: 'incomplete', last_attempt_at: new Date(now).toISOString(), last_complete_at: snapshot.synced_at,
    }, expected, now);
    expect(report).toMatchObject({ state: 'incomplete', attemptAt: new Date(now).toISOString() });
    if (!('scope' in report)) throw new Error('Expected retained report scope');
    expect(productPerformance('SKU', report.daysBySku.get('SKU') ?? [], report.scope).salesCents).toBe(0);
  });

  it('does not display legacy incomplete rows as the last complete report', () => {
    const partial = { ...snapshot, status: 'incomplete', last_attempt_at: new Date(now).toISOString(), last_complete_at: null };
    expect(readProductReport(partial, expected, now)).toEqual({ state: 'incomplete' });
  });
});
