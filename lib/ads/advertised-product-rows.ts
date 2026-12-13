import type { ProductDay } from './product-performance';

const ATTRIBUTION_BASIS = '7-day click';

interface Scope {
  profileId: string;
  marketplaceId: string;
  startDate: string;
  endDate: string;
}

export type ProductRowMapping =
  | { state: 'normalized'; observations: ProductDay[] }
  | { state: 'unusable'; reason: 'invalid identity or scope' | 'duplicate ad-day' | 'empty report'; rowNumber: number | null };

const numberLiteral = Symbol('report number literal');
const numericColumns = new Set(['adId', 'adGroupId', 'campaignId', 'keywordId', 'cost', 'sales7d', 'attributedSalesSameSku7d', 'clicks', 'purchases7d']);

/** Retain number tokens before JSON.parse's IEEE-754 conversion loses precision. */
export function preserveReportNumber(key: string, value: unknown, context?: { source: string }): unknown {
  if (typeof value !== 'number' || !numericColumns.has(key)) return value;
  if (!context?.source) throw new Error('Exact report numbers require JSON source support.');
  return { [numberLiteral]: context.source };
}

function literal(value: unknown): string | null {
  return value && typeof value === 'object' && numberLiteral in value ? (value as { [numberLiteral]: string })[numberLiteral] : null;
}

/** Convert finite nonnegative exact cents. Avoid rounding observations before summing. */
export function reportMoneyCents(value: unknown): number | null {
  const raw = literal(value);
  if (raw === null) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) return null;
  const [, whole, fraction = ''] = match;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function reportCount(value: unknown): number | null {
  const raw = literal(value);
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function reportIdentifier(value: unknown): string | null {
  const raw = typeof value === 'string' ? value : literal(value);
  return raw && /^[1-9]\d*$/.test(raw) ? raw : null;
}

export function isReportDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

/** Map observations for isolated review, with no completeness or maturity claim. */
export function mapAdvertisedProductRows(rows: unknown[], scope: Scope): ProductRowMapping {
  if (!rows.length) return { state: 'unusable', reason: 'empty report', rowNumber: null };
  const observations: ProductDay[] = [];
  const seen = new Set<string>();
  for (const [index, item] of rows.entries()) {
    const rowNumber = index + 1;
    const invalid = { state: 'unusable', reason: 'invalid identity or scope', rowNumber } as const;
    if (!item || typeof item !== 'object' || Array.isArray(item)) return invalid;
    const row = item as Record<string, unknown>;
    const adId = reportIdentifier(row.adId);
    const day = row.date;
    if (!adId || typeof row.advertisedSku !== 'string' || row.advertisedSku.trim() === '' ||
        row.campaignBudgetCurrencyCode !== 'USD' || !isReportDay(day) || day < scope.startDate || day > scope.endDate) return invalid;
    const key = `${adId}:${day}`;
    if (seen.has(key)) return { state: 'unusable', reason: 'duplicate ad-day', rowNumber };
    seen.add(key);
    observations.push({
      sku: row.advertisedSku,
      marketplaceId: scope.marketplaceId, profileId: scope.profileId, attributionBasis: ATTRIBUTION_BASIS, currency: 'USD',
      adId, date: day, costCents: reportMoneyCents(row.cost), salesCents: reportMoneyCents(row.sales7d),
      promotedSalesCents: reportMoneyCents(row.attributedSalesSameSku7d),
      clicks: reportCount(row.clicks), purchases: reportCount(row.purchases7d),
    });
  }
  return { state: 'normalized', observations };
}
