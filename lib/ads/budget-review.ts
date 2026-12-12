import { reviewSignals, type ReviewThresholds } from './review-signals';

interface BudgetCandidate {
  campaignId: string;
  name: string;
  dailyBudgetCents: number;
  costCents: number;
  salesCents: number;
  outOfBudgetDays: number;
  minimumDays: boolean;
  skuCount: number;
  stockCheckedAt: string;
}

interface CampaignMirrorState {
  state: string;
  daily_budget: number | null;
}

export type BudgetReview =
  | { state: 'missing' | 'unavailable' | 'incomplete' | 'provisional' | 'stale' | 'unconfigured' }
  | { state: 'current'; startDate: string; endDate: string; attributionBasis: string; candidates: BudgetCandidate[]; insufficient: number };

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function quantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function date(value: unknown): number {
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

function calendarDay(value: unknown): value is string {
  const time = date(value);
  return text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function exhaustionEvidence(row: Record<string, unknown>, start: number, end: number) {
  if (row.budgetSignal === 'amazon-out-of-budget') {
    const count = row.outOfBudgetDays;
    if ((count === 0 || quantity(count)) && count <= (end - start) / 86_400_000 + 1) {
      return { outOfBudgetDays: count, minimumDays: false };
    }
    return null;
  }
  if (row.budgetSignal !== 'amazon-time-in-budget' ||
      !Array.isArray(row.budgetPeriods) || row.budgetPeriods.length === 0) return null;
  const periods: { first: number; last: number; exhausted: boolean }[] = [];
  for (const item of row.budgetPeriods) {
    if (!item || typeof item !== 'object' || !calendarDay(item.startDate) || !calendarDay(item.endDate) ||
        typeof item.percentTimeInBudget !== 'number' || !Number.isFinite(item.percentTimeInBudget) ||
        item.percentTimeInBudget < 0 || item.percentTimeInBudget > 100) return null;
    const first = date(item.startDate);
    const last = date(item.endDate);
    if (first < start || last > end || first > last) return null;
    periods.push({ first, last, exhausted: item.percentTimeInBudget < 100 });
  }
  periods.sort((a, b) => a.first - b.first);
  if (periods.some((period, index) => index > 0 && period.first <= periods[index - 1].last)) return null;
  // Each disjoint range below 100% proves at least one distinct day.
  return { outOfBudgetDays: periods.filter(period => period.exhausted).length, minimumDays: true };
}

/** Use normalized, source-verified campaign totals and published stock checks. */
export function readBudgetReview(value: unknown, now: number, thresholds: ReviewThresholds, campaignMirror: ReadonlyMap<string, CampaignMirrorState> | null): BudgetReview {
  if (value === null) return { state: 'missing' };
  if (!value || typeof value !== 'object') return { state: 'unavailable' };
  const snapshot = value as Record<string, unknown>;
  if (snapshot.status === 'incomplete') return { state: 'incomplete' };
  if (snapshot.status !== 'complete' || !calendarDay(snapshot.start_date) || !calendarDay(snapshot.end_date) ||
      snapshot.start_date > snapshot.end_date || !text(snapshot.attribution_basis) || snapshot.currency !== 'USD' ||
      !Array.isArray(snapshot.campaigns)) return { state: 'unavailable' };
  if (snapshot.campaigns.length === 0) return { state: 'incomplete' };
  const start = date(snapshot.start_date);
  const end = date(snapshot.end_date);
  const closed = date(snapshot.window_closed_at);
  const mature = date(snapshot.mature_after);
  const synced = date(snapshot.synced_at);
  const expires = date(snapshot.expires_at);
  if (![closed, mature, synced, expires].every(Number.isFinite) || closed < end + 86_400_000 ||
      mature < closed || synced < closed || synced > now || expires <= synced) return { state: 'unavailable' };
  if (expires <= now) return { state: 'stale' };
  if (synced < mature) return { state: 'provisional' };
  if (!campaignMirror) return { state: 'unavailable' };
  if (thresholds.targetAcos === null || !Number.isFinite(thresholds.targetAcos) || thresholds.targetAcos <= 0 ||
      !quantity(thresholds.minOutOfBudgetDays)) return { state: 'unconfigured' };

  const candidates: BudgetCandidate[] = [];
  const seen = new Set<string>();
  let insufficient = 0;
  for (const value of snapshot.campaigns) {
    if (!value || typeof value !== 'object') return { state: 'unavailable' };
    const row = value as Record<string, unknown>;
    if (!text(row.campaignId) || seen.has(row.campaignId)) return { state: 'unavailable' };
    seen.add(row.campaignId);
    if (row.state === 'paused' || row.state === 'archived') continue;
    const exhaustion = exhaustionEvidence(row, start, end);
    if (row.state !== 'enabled' || !text(row.name) || !quantity(row.dailyBudgetCents) ||
        !quantity(row.costCents) || !quantity(row.salesCents) || !quantity(row.purchases) || !exhaustion ||
        row.membershipComplete !== true || !Array.isArray(row.advertisedSkus) || row.advertisedSkus.length === 0 ||
        !row.advertisedSkus.every(text) || new Set(row.advertisedSkus).size !== row.advertisedSkus.length ||
        !Array.isArray(row.stockChecks) || row.stockChecks.length !== row.advertisedSkus.length ||
        !text(row.stockCheckedAt)) { insufficient++; continue; }
    const current = campaignMirror.get(row.campaignId);
    if (current?.state !== 'enabled' || typeof current.daily_budget !== 'number' ||
        Math.abs(current.daily_budget * 100 - row.dailyBudgetCents) >= 1e-6 ||
        !Number.isFinite(current.daily_budget)) { insufficient++; continue; }
    const stockChecked = date(row.stockCheckedAt);
    const stockExpires = date(row.stockExpiresAt);
    if (!Number.isFinite(stockChecked) || stockChecked > now || stockChecked < closed ||
        !Number.isFinite(stockExpires) || stockExpires <= now) { insufficient++; continue; }
    const supportedSkus = new Set<string>();
    for (const check of row.stockChecks) {
      if (check && text(check.sku) && check.supportsAdditionalDemand === true) supportedSkus.add(check.sku);
    }
    if (!row.advertisedSkus.every(sku => supportedSkus.has(sku))) { insufficient++; continue; }
    const signals = reviewSignals({
      state: 'enabled', complete: true, fresh: true, mature: true,
      cost: row.costCents / 100, sales: row.salesCents / 100, purchases: row.purchases, clicks: null,
      supplySupportsAdditionalDemand: true, outOfBudgetDays: exhaustion.outOfBudgetDays,
    }, { ...thresholds, minOutOfBudgetDays: Math.max(2, thresholds.minOutOfBudgetDays) });
    if (!signals.includes('budget-review')) continue;
    candidates.push({
      campaignId: row.campaignId, name: row.name, dailyBudgetCents: row.dailyBudgetCents,
      costCents: row.costCents, salesCents: row.salesCents, ...exhaustion,
      skuCount: row.advertisedSkus.length, stockCheckedAt: row.stockCheckedAt,
    });
  }
  candidates.sort((a, b) => b.outOfBudgetDays - a.outOfBudgetDays || b.salesCents - a.salesCents);
  return { state: 'current', startDate: snapshot.start_date, endDate: snapshot.end_date, attributionBasis: snapshot.attribution_basis, candidates, insufficient };
}
