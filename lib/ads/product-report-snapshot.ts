import type { ProductDay, ProductReportScope } from './product-performance';

export type ProductReportSnapshot =
  | { state: 'missing' | 'unavailable' | 'incomplete' }
  | { state: 'current' | 'provisional' | 'stale' | 'incomplete'; scope: ProductReportScope; daysBySku: Map<string, ProductDay[]>; mature: boolean; attemptAt?: string };

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isProductDay(value: unknown): value is ProductDay {
  if (value === null || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.sku === 'string' && row.sku.trim() !== '' &&
    typeof row.adId === 'string' && row.adId.trim() !== '' && validDate(row.date) &&
    [row.costCents, row.salesCents, row.promotedSalesCents, row.clicks, row.purchases]
      .every(metric => metric === null || (typeof metric === 'number' && Number.isSafeInteger(metric) && metric >= 0));
}

export function readProductReport(value: unknown, expected: { marketplaceId: string; profileId: string }, now: number): ProductReportSnapshot {
  if (value === null) return { state: 'missing' };
  if (typeof value !== 'object' || !value) return { state: 'unavailable' };
  const {
    status, marketplace_id, profile_id, currency, attribution_basis,
    start_date, end_date, window_closed_at, synced_at, expires_at, mature_after, observations, last_attempt_at, last_complete_at,
  } = value as Record<string, unknown>;
  if (marketplace_id !== expected.marketplaceId || profile_id !== expected.profileId) return { state: 'unavailable' };
  const incomplete = status === 'incomplete';
  const attempt = typeof last_attempt_at === 'string' ? Date.parse(last_attempt_at) : NaN;
  const completed = typeof last_complete_at === 'string' ? Date.parse(last_complete_at) : NaN;
  if (incomplete && (!Number.isFinite(attempt) || attempt > now || completed > attempt ||
      typeof synced_at !== 'string' || completed !== Date.parse(synced_at) ||
      !Array.isArray(observations) || observations.length === 0)) {
    return { state: 'incomplete' };
  }
  if ((!incomplete && status !== 'complete') || !validDate(start_date) || !validDate(end_date) || end_date < start_date ||
      currency !== 'USD' || typeof attribution_basis !== 'string' || attribution_basis.trim() === '' ||
      typeof window_closed_at !== 'string' || typeof synced_at !== 'string' ||
      typeof expires_at !== 'string' || typeof mature_after !== 'string' ||
      !Array.isArray(observations) || !observations.every(isProductDay)) return { state: 'unavailable' };
  if (observations.length === 0) return { state: 'incomplete' };
  const synced = Date.parse(synced_at);
  const expires = Date.parse(expires_at);
  const matureAfter = Date.parse(mature_after);
  const closed = Date.parse(window_closed_at);
  const earliestClose = Date.parse(end_date) + 86_400_000;
  if (![synced, expires, matureAfter, closed].every(Number.isFinite) || closed < earliestClose ||
      synced > now || synced < closed || expires <= synced || matureAfter < closed) return { state: 'unavailable' };

  const scope = {
    ...expected, currency, attributionBasis: attribution_basis, startDate: start_date, endDate: end_date, complete: true,
  };
  const daysBySku = new Map<string, ProductDay[]>();
  const seen = new Set<string>();
  for (const row of observations) {
    if (row.marketplaceId !== expected.marketplaceId || row.profileId !== expected.profileId ||
        row.currency !== currency || row.attributionBasis !== attribution_basis ||
        row.date < start_date || row.date > end_date) return { state: 'unavailable' };
    const key = JSON.stringify([row.adId, row.date]);
    if (seen.has(key)) return { state: 'unavailable' };
    seen.add(key);
    const days = daysBySku.get(row.sku) ?? [];
    days.push(row);
    daysBySku.set(row.sku, days);
  }
  // A pre-maturity pull stays provisional even after the calendar moves on.
  const mature = synced >= matureAfter;
  const state = incomplete ? 'incomplete' : expires <= now ? 'stale' : mature ? 'current' : 'provisional';
  return { state, scope, daysBySku, mature, attemptAt: incomplete ? new Date(attempt).toISOString() : undefined };
}
