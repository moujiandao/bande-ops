import { acos } from './metrics';

/** Normalized internal product-day observations, after source validation. */
export interface ProductDay {
  sku: string;
  marketplaceId: string;
  profileId: string;
  attributionBasis: string;
  currency: string;
  adId: string;
  date: string;
  costCents: number | null;
  salesCents: number | null;
  promotedSalesCents: number | null;
  clicks: number | null;
  purchases: number | null;
}

export interface ProductPerformance {
  costCents: number | null;
  salesCents: number | null;
  promotedSalesCents: number | null;
  clicks: number | null;
  purchases: number | null;
  acos: number | null;
}

export interface ProductReportScope {
  marketplaceId: string;
  profileId: string;
  attributionBasis: string;
  currency: string;
  startDate: string;
  endDate: string;
  complete: boolean;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Only product-grain observations belong here. The caller confirms the report
 * covers the entire requested window and has reconciled duplicate report runs.
 * An absent SKU row remains unknown without source-specific zero evidence.
 */
export function productPerformance(
  sku: string,
  rows: ProductDay[],
  scope: ProductReportScope,
): ProductPerformance {
  const unknown: ProductPerformance = { costCents: null, salesCents: null, promotedSalesCents: null, clicks: null, purchases: null, acos: null };
  if (!scope.complete || !sku || !scope.marketplaceId || !scope.profileId || !scope.attributionBasis || !scope.currency ||
      !validDate(scope.startDate) || !validDate(scope.endDate) || scope.startDate > scope.endDate) return unknown;
  const selected = rows.filter(row => row.sku === sku);
  if (selected.length === 0) return unknown;
  const keys = new Set<string>();
  let cost = 0;
  let sales = 0;
  let promotedSales: number | null = 0;
  let clicks = 0;
  let purchases = 0;
  for (const row of selected) {
    const key = `${row.date}\u0000${row.adId}`;
    if (!row.adId || !validDate(row.date) || row.date < scope.startDate || row.date > scope.endDate ||
        row.marketplaceId !== scope.marketplaceId || row.profileId !== scope.profileId ||
        row.attributionBasis !== scope.attributionBasis || row.currency !== scope.currency || keys.has(key)) return unknown;
    keys.add(key);
    const values = [row.costCents, row.salesCents, row.clicks, row.purchases];
    if (values.some(value => value === null || !Number.isSafeInteger(value) || value < 0)) return unknown;
    cost += row.costCents!;
    sales += row.salesCents!;
    if (promotedSales !== null) {
      const promoted = row.promotedSalesCents;
      if (promoted === null || !Number.isSafeInteger(promoted) || promoted < 0 || promoted > row.salesCents!) promotedSales = null;
      else {
        promotedSales += promoted;
        if (!Number.isSafeInteger(promotedSales)) promotedSales = null;
      }
    }
    clicks += row.clicks!;
    purchases += row.purchases!;
    if (![cost, sales, clicks, purchases].every(Number.isSafeInteger)) return unknown;
  }
  return { costCents: cost, salesCents: sales, promotedSalesCents: promotedSales, clicks, purchases, acos: acos(cost, sales) };
}
