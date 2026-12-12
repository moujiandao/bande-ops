import { describe, expect, it } from 'vitest';
import { readBudgetReview as readBudgetSnapshot } from './budget-review';

const now = Date.parse('2026-12-11T12:00:00Z');
const thresholds = { minWasteSpend: null, minWasteClicks: null, targetAcos: 0.25, minOutOfBudgetDays: 2 };
const campaignMirror = new Map([
  ['shared', { state: 'enabled', daily_budget: 50 }],
  ['second', { state: 'enabled', daily_budget: 50 }],
]);
function readBudgetReview(value: unknown, time: number, policy: typeof thresholds) {
  return readBudgetSnapshot(value, time, policy, campaignMirror);
}
const campaign = {
  campaignId: 'shared', name: 'Shared campaign', state: 'enabled', dailyBudgetCents: 5000,
  costCents: 4000, salesCents: 20000, purchases: 5, outOfBudgetDays: 3, budgetSignal: 'amazon-out-of-budget',
  membershipComplete: true, advertisedSkus: ['SKU-1', 'SKU-2'],
  stockCheckedAt: '2026-12-11T08:00:00Z', stockExpiresAt: '2026-12-12T08:00:00Z',
  stockChecks: ['SKU-1', 'SKU-2'].map(sku => ({ sku, supportsAdditionalDemand: true })),
};
const snapshot = {
  status: 'complete', currency: 'USD', attribution_basis: '7-day click', start_date: '2026-11-24', end_date: '2026-11-30',
  window_closed_at: '2026-12-01T08:00:00Z', mature_after: '2026-12-08T08:00:00Z',
  synced_at: '2026-12-11T08:00:00Z', expires_at: '2026-12-12T08:00:00Z', campaigns: [campaign],
};
const budgetPeriods = [
  { startDate: '2026-11-24', endDate: '2026-11-25', percentTimeInBudget: 80 },
  { startDate: '2026-11-27', endDate: '2026-11-28', percentTimeInBudget: 90 },
];

describe('campaign budget review', () => {
  it('shows one shared budget and ranks repeated budget exhaustion first', () => {
    const reviewed = readBudgetReview({ ...snapshot, campaigns: [
      { ...campaign, campaignId: 'second', outOfBudgetDays: 2, salesCents: 40000 },
      campaign,
    ] }, now, thresholds);
    expect(reviewed).toMatchObject({ state: 'current', candidates: [
      { campaignId: 'shared', dailyBudgetCents: 5000, skuCount: 2, minimumDays: false },
      { campaignId: 'second' },
    ] });
  });

  it('uses dated averages only as a lower bound for disjoint periods', () => {
    const dated = { ...campaign, budgetSignal: 'amazon-time-in-budget', budgetPeriods };
    expect(readBudgetReview({ ...snapshot, campaigns: [dated] }, now, thresholds))
      .toMatchObject({ state: 'current', candidates: [{ campaignId: 'shared', outOfBudgetDays: 2, minimumDays: true }] });
    expect(readBudgetReview({ ...snapshot, campaigns: [dated] }, now, { ...thresholds, minOutOfBudgetDays: 3 }))
      .toMatchObject({ state: 'current', candidates: [] });
  });

  it.each([
    [budgetPeriods[0], { ...budgetPeriods[1], startDate: '2026-11-25' }],
    [budgetPeriods[0], { ...budgetPeriods[1], percentTimeInBudget: -1 }],
    [budgetPeriods[0], { ...budgetPeriods[1], percentTimeInBudget: 100 }],
    [budgetPeriods[0], { ...budgetPeriods[1], endDate: '2026-12-01' }],
  ])('does not infer repeated exhaustion from invalid or insufficient dated averages', (first, second) => {
    const dated = { ...campaign, budgetSignal: 'amazon-time-in-budget', budgetPeriods: [first, second] };
    expect(readBudgetReview({ ...snapshot, campaigns: [dated] }, now, thresholds))
      .toMatchObject({ state: 'current', candidates: [] });
  });

  it.each([
    { outOfBudgetDays: 1 }, { costCents: 10000 }, { budgetSignal: 'daily spend proxy' }, { budgetSignal: 'amazon-budget-usage' },
    { stockChecks: [{ sku: 'SKU-1', supportsAdditionalDemand: true }, { sku: 'OTHER', supportsAdditionalDemand: true }] },
    { stockExpiresAt: '2026-12-11T10:00:00Z' }, { membershipComplete: false },
    { outOfBudgetDays: 8 }, { state: 'paused' },
  ])('suppresses budget review without sufficient qualifying evidence (%j)', patch => {
    expect(readBudgetReview({ ...snapshot, campaigns: [{ ...campaign, ...patch }] }, now, { ...thresholds, minOutOfBudgetDays: 1 }))
      .toMatchObject({ state: 'current', candidates: [] });
  });

  it('withholds recommendations from old, early, empty or duplicate data', () => {
    expect(readBudgetReview({ ...snapshot, campaigns: [] }, now, thresholds).state).toBe('incomplete');
    expect(readBudgetReview({ ...snapshot, synced_at: '2026-12-04T08:00:00Z' }, now, thresholds).state).toBe('provisional');
    expect(readBudgetReview({ ...snapshot, campaigns: [campaign, campaign] }, now, thresholds).state).toBe('unavailable');
    expect(readBudgetReview(snapshot, Date.parse(snapshot.expires_at), thresholds).state).toBe('stale');
  });
  it.each([
    { state: 'paused', daily_budget: 50 }, { state: 'enabled', daily_budget: 75 },
    { state: 'enabled', daily_budget: NaN }, { state: 'enabled', daily_budget: null },
  ])('withholds a recommendation when the synced campaign disagrees (%j)', current => {
    expect(readBudgetSnapshot(snapshot, now, thresholds, new Map([['shared', current]])))
      .toMatchObject({ state: 'current', candidates: [], insufficient: 1 });
  });
});
