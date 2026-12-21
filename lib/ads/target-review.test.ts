import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { fakeTargetSource } from './fake-target-review';
import { proposeBid, resolveTargetBid, targetReview, targetWindow } from './target-review';
import { assertTargetReports } from './target-source';

describe('read-only bid proposals', () => {
  const metrics = { clicks: 9, costCents: 60, salesCents: 100 };
  it.each([
    [60, 98], [61, 98], [59, null], [30, null], [29, 180], [0, 180],
  ])('spend %i cents per dollar gives %s cents from a $1.50 bid', (costCents, expected) => {
    expect(proposeBid({ ...metrics, costCents }, 150)?.next ?? null).toBe(expected);
  });
  it.each([{ clicks: 8 }, { salesCents: 0 }, { clicks: null }, { salesCents: null }, { costCents: null }])(
    'withholds proposals for %o', override => expect(proposeBid({ ...metrics, ...override }, 100)).toBeNull(),
  );
  it('requires a known current bid', () => expect(proposeBid(metrics, null)).toBeNull());

  it('only inherits an exact automatic default when an explicit bid is absent', () => {
    const target = { campaignId: 'c', adGroupId: 'g', kind: 'Automatic' as const };
    const group = { campaignId: 'c', adGroupId: 'g', defaultBid: 0.52 };
    expect(resolveTargetBid(target, undefined, group)).toEqual({ bid: 52, inherited: true });
    expect(resolveTargetBid(target, 0.29, group)).toEqual({ bid: 29, inherited: false });
    expect(resolveTargetBid(target, 0.123, group).bid).toBeNull();
    expect(resolveTargetBid(target, null, { ...group, adGroupId: 'other' }).bid).toBeNull();
    expect(resolveTargetBid(target, null, { ...group, campaignId: 'other' }).bid).toBeNull();
    expect(resolveTargetBid({ ...target, kind: 'Product' }, null, group).bid).toBeNull();
  });
});

describe('target coverage', () => {
  const now = new Date('2026-06-04T06:59:59Z');
  it('uses Pacific days and clamps calendar months', () => {
    expect(targetWindow(now)).toEqual({ start: '2026-02-28', end: '2026-05-31' });
    expect(targetWindow(new Date('2026-06-04T07:00:00Z'))).toEqual({ start: '2026-03-01', end: '2026-06-01' });
  });
  it('includes earlier observations only when requested and reports gaps', () => {
    const source = fakeTargetSource(now);
    const review = targetReview(source, now);
    expect(review.rows[0].clicks).toBe(12);
    expect(review.gaps).toBe('2026-03-01 to 2026-05-30');
    expect(targetReview(source, now, true).rows[0].clicks).toBe(18);
  });
  it('offers earlier configured observations across gaps beyond six months', () => {
    const source = fakeTargetSource(now);
    const date = '2025-06-01';
    source.history[0] = {
      ...source.history[0], startDate: date, endDate: date,
      days: source.history[0].days.map(day => ({ ...day, date })),
    };
    expect(targetReview(source, now).earlier).toBe(date);
    expect(targetReview(source, now, true)).toMatchObject({
      start: date, gaps: '2025-06-02 to 2026-02-27, 2026-03-01 to 2026-05-30',
    });
  });
  it('does not mix performance across conflicting historical target kinds', () => {
    const source = fakeTargetSource(now);
    source.history[1].days[0].kind = 'Product';
    expect(targetReview(source, now).rows[0]).toMatchObject({
      status: 'Ambiguous target', bid: null, clicks: null, costCents: null, salesCents: null, acos: null,
      dates: '', proposal: null,
    });
  });
  it('uses generation time even for old periods and clips maturity to the included end', () => {
    const source = fakeTargetSource(now);
    source.history[1].generatedAt = '2026-03-08T07:59:59Z';
    expect(targetReview(source, now).periods[0].provisional).toBe(true);
    source.history[1].generatedAt = '2026-03-08T08:00:00Z';
    source.history[1].endDate = '2026-03-01';
    expect(targetReview(source, now).periods[0].provisional).toBe(true);
    source.history[1].endDate = '2026-02-28';
    expect(targetReview(source, now).periods[0].provisional).toBe(false);
  });
  it('keeps unknown metrics, missing dates, ambiguous and disabled bids out of selection', () => {
    const source = fakeTargetSource(now);
    source.history[1].days[0].salesCents = null;
    source.targets.push(source.targets[1]);
    source.targets.push({ ...source.targets[0], adGroupId: 'different' });
    const { rows } = targetReview(source, now);
    expect(rows.every(row => !row.proposal)).toBe(true);
    expect(rows[0].salesCents).toBeNull();
    expect(rows[1]).toMatchObject({ bid: null, clicks: null, costCents: null, salesCents: null, acos: null,
      status: 'Ambiguous target' });
    expect(rows[4].clicks).toBeNull();
  });
  it('rejects duplicate, oversized, overlapping or unbounded configuration', () => {
    const report = { reportId: 'first', startDate: '2026-02-01', endDate: '2026-02-28' };
    expect(() => assertTargetReports([report])).not.toThrow();
    expect(() => assertTargetReports([report, { ...report, reportId: 'second', startDate: report.endDate }])).toThrow();
    expect(() => assertTargetReports([report, { ...report, startDate: '2026-03-01', endDate: '2026-03-01' }])).toThrow();
    expect(() => assertTargetReports([{ ...report, endDate: '2026-03-04' }])).toThrow();
    expect(() => assertTargetReports(Array(7).fill(report))).toThrow();
  });
});
