import { acos as computeAcos, roas as computeRoas } from './metrics';
import type { CampaignState, CampaignTargetingType } from './types';

/**
 * Pure, framework-free helpers for the ads table's client-side UX: free-text
 * search, status/targeting filters, multi-column sorting, totals aggregation,
 * pagination, and CSV export. Kept pure (no React, no Supabase) so every
 * invariant — especially UNKNOWN never folding to 0 — is unit-testable in
 * isolation and the table component stays a clean renderer.
 */

/** Minimal shape searchCampaigns needs. */
export interface SearchableCampaign {
  name: string;
  state: string;
  campaign_id?: string;
}

/** Minimal shape sortBySpend needs: the (UNKNOWN-aware) spend. */
export interface SpendSortableRow {
  /** null = UNKNOWN (Amazon gave no number); must never sort as 0. */
  cost: number | null;
}

/** Minimal shape sortByAcos needs: the (UNKNOWN-aware) computed ACOS ratio. */
export interface AcosSortableRow {
  /** null = UNKNOWN (no spend/sales, or divide-by-zero); must never sort as 0. */
  acos: number | null;
}

export type SortDirection = 'asc' | 'desc';

export type StateFilter = 'all-but-archived' | 'all' | CampaignState;

export type TargetingFilter = 'all' | CampaignTargetingType;

export type CampaignSortKey =
  | 'name'
  | 'state'
  | 'start_date'
  | 'end_date'
  | 'daily_budget'
  | 'impressions'
  | 'clicks'
  | 'cost'
  | 'sales'
  | 'acos'
  | 'roas';

export interface SortableCampaignRow {
  name: string;
  state: CampaignState;
  start_date: string | null;
  end_date: string | null;
  daily_budget: number | null;
  impressions: number | null;
  clicks: number | null;
  cost: number | null;
  sales: number | null;
  acos: number | null;
  roas: number | null;
}

/**
 * Case-insensitive substring filter over name, campaign_id (if present), and
 * state. An empty or whitespace-only query returns the input rows unchanged.
 */
export function searchCampaigns<T extends SearchableCampaign>(
  rows: T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (q === '') return rows;

  return rows.filter((row) => {
    const haystack = `${row.name} ${row.campaign_id ?? ''} ${row.state}`.toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Filter campaigns by lifecycle state. Defaults in Seller Central to
 * 'all-but-archived' (enabled + paused).
 */
export function filterByState<T extends { state: CampaignState }>(
  rows: T[],
  filter: StateFilter,
): T[] {
  if (filter === 'all') return rows;
  if (filter === 'all-but-archived') {
    return rows.filter((row) => row.state !== 'archived');
  }
  return rows.filter((row) => row.state === filter);
}

/** Filter campaigns by Sponsored Products targeting type. */
export function filterByTargeting<
  T extends { targeting_type: CampaignTargetingType | null },
>(rows: T[], filter: TargetingFilter): T[] {
  if (filter === 'all') return rows;
  return rows.filter((row) => row.targeting_type === filter);
}

/**
 * Shared comparator core for nullable numeric fields. KNOWN values order by
 * `dir`; UNKNOWN (null) is parked at the END regardless of direction so a null
 * never masquerades as 0 or highest.
 */
function sortByNullableNumber<T>(
  rows: T[],
  dir: SortDirection,
  pick: (row: T) => number | null,
): T[] {
  const factor = dir === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    const av = pick(a);
    const bv = pick(b);
    const aUnknown = av === null;
    const bUnknown = bv === null;

    if (aUnknown && bUnknown) return 0;
    if (aUnknown) return 1;
    if (bUnknown) return -1;

    return ((av as number) - (bv as number)) * factor;
  });
}

/**
 * Shared comparator core for nullable strings (e.g. ISO dates 'YYYY-MM-DD').
 * UNKNOWN (null) always sinks to the bottom regardless of direction.
 */
function sortByNullableString<T>(
  rows: T[],
  dir: SortDirection,
  pick: (row: T) => string | null,
): T[] {
  const factor = dir === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    const av = pick(a);
    const bv = pick(b);
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    return av.localeCompare(bv) * factor;
  });
}

/**
 * Sort rows by ad spend (cost). UNKNOWN spend sorts to the end, never as 0.
 */
export function sortBySpend<T extends SpendSortableRow>(
  rows: T[],
  dir: SortDirection,
): T[] {
  return sortByNullableNumber(rows, dir, (row) => row.cost);
}

/**
 * Sort rows by COMPUTED ACOS. UNKNOWN ACOS (null) sorts to the end, never as 0.
 */
export function sortByAcos<T extends AcosSortableRow>(
  rows: T[],
  dir: SortDirection,
): T[] {
  return sortByNullableNumber(rows, dir, (row) => row.acos);
}

/**
 * Multi-column sorter for the campaign table. Every nullable column preserves
 * the UNKNOWN-at-bottom invariant regardless of sort direction.
 */
export function sortCampaigns<T extends SortableCampaignRow>(
  rows: T[],
  key: CampaignSortKey,
  dir: SortDirection,
): T[] {
  switch (key) {
    case 'name': {
      const factor = dir === 'asc' ? 1 : -1;
      return [...rows].sort(
        (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * factor,
      );
    }
    case 'state': {
      const rank: Record<CampaignState, number> = {
        enabled: 0,
        paused: 1,
        archived: 2,
      };
      const factor = dir === 'asc' ? 1 : -1;
      return [...rows].sort((a, b) => (rank[a.state] - rank[b.state]) * factor);
    }
    case 'start_date':
      return sortByNullableString(rows, dir, (r) => r.start_date);
    case 'end_date':
      return sortByNullableString(rows, dir, (r) => r.end_date);
    case 'daily_budget':
      return sortByNullableNumber(rows, dir, (r) => r.daily_budget);
    case 'impressions':
      return sortByNullableNumber(rows, dir, (r) => r.impressions);
    case 'clicks':
      return sortByNullableNumber(rows, dir, (r) => r.clicks);
    case 'cost':
      return sortByNullableNumber(rows, dir, (r) => r.cost);
    case 'sales':
      return sortByNullableNumber(rows, dir, (r) => r.sales);
    case 'acos':
      return sortByNullableNumber(rows, dir, (r) => r.acos);
    case 'roas':
      return sortByNullableNumber(rows, dir, (r) => r.roas);
  }
}

export interface MetricSummary {
  /** Sum of known values, or null when no rows have a known value. */
  sum: number | null;
  knownCount: number;
  unknownCount: number;
}

export interface CampaignTotals {
  totalCount: number;
  dailyBudget: MetricSummary;
  impressions: MetricSummary;
  clicks: MetricSummary;
  cost: MetricSummary;
  sales: MetricSummary;
  /** Aggregate ACOS over rows where BOTH cost and sales are known. */
  acos: number | null;
  /** Aggregate ROAS over rows where BOTH cost and sales are known. */
  roas: number | null;
  /** Count of rows excluded from aggregate ACOS/ROAS because cost or sales was UNKNOWN. */
  ratioUnknownCount: number;
}

function summarizeNumeric<T>(
  rows: T[],
  pick: (row: T) => number | null,
): MetricSummary {
  let sum = 0;
  let knownCount = 0;
  let unknownCount = 0;

  for (const row of rows) {
    const v = pick(row);
    if (v === null || !Number.isFinite(v)) {
      unknownCount += 1;
    } else {
      sum += v;
      knownCount += 1;
    }
  }

  return {
    sum: knownCount > 0 ? sum : null,
    knownCount,
    unknownCount,
  };
}

/**
 * Compute the footer summary row over the filtered campaigns. Preserves UNKNOWN
 * honesty: if all rows have null for a metric, the sum is null (never 0);
 * callers can inspect `unknownCount` to indicate partial totals.
 */
export function summarizeCampaigns<
  T extends Pick<
    SortableCampaignRow,
    'daily_budget' | 'impressions' | 'clicks' | 'cost' | 'sales'
  >,
>(rows: T[]): CampaignTotals {
  const dailyBudget = summarizeNumeric(rows, (r) => r.daily_budget);
  const impressions = summarizeNumeric(rows, (r) => r.impressions);
  const clicks = summarizeNumeric(rows, (r) => r.clicks);
  const cost = summarizeNumeric(rows, (r) => r.cost);
  const sales = summarizeNumeric(rows, (r) => r.sales);

  // Only rows with BOTH known cost and known sales enter the aggregate ratio,
  // so a campaign with spend but UNKNOWN sales never folds its UNKNOWN sales
  // into the denominator as 0.
  let pairedCost = 0;
  let pairedSales = 0;
  let pairedCount = 0;
  let ratioUnknownCount = 0;
  for (const row of rows) {
    if (
      row.cost !== null &&
      Number.isFinite(row.cost) &&
      row.sales !== null &&
      Number.isFinite(row.sales)
    ) {
      pairedCost += row.cost;
      pairedSales += row.sales;
      pairedCount += 1;
    } else {
      ratioUnknownCount += 1;
    }
  }

  return {
    totalCount: rows.length,
    dailyBudget,
    impressions,
    clicks,
    cost,
    sales,
    acos: pairedCount > 0 ? computeAcos(pairedCost, pairedSales) : null,
    roas: pairedCount > 0 ? computeRoas(pairedSales, pairedCost) : null,
    ratioUnknownCount,
  };
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  /** 1-indexed first item number on this page (0 when empty). */
  startIndex: number;
  /** 1-indexed last item number on this page (0 when empty). */
  endIndex: number;
}

/** Slice rows into a 1-indexed page, clamping out-of-range page numbers safely. */
export function paginateRows<T>(
  rows: T[],
  page: number,
  pageSize: number,
): PaginatedResult<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Math.floor(page)), totalPages);

  if (totalItems === 0) {
    return {
      items: [],
      page: 1,
      pageSize: safeSize,
      totalItems: 0,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
    };
  }

  const zeroStart = (safePage - 1) * safeSize;
  const items = rows.slice(zeroStart, zeroStart + safeSize);

  return {
    items,
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex: zeroStart + 1,
    endIndex: zeroStart + items.length,
  };
}

export interface CsvExportRow {
  campaign_id: string;
  name: string;
  marketplace_id: string;
  state: CampaignState;
  targeting_type: CampaignTargetingType | null;
  start_date: string | null;
  end_date: string | null;
  daily_budget: number | null;
  impressions: number | null;
  clicks: number | null;
  cost: number | null;
  sales: number | null;
  acos: number | null;
  roas: number | null;
}

function escapeCsvCell(raw: string): string {
  // Defend against spreadsheet formula injection (including leading whitespace)
  // when exported CSV is opened in Excel/Sheets.
  const safe = /^[\t\r\n ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Serialize campaign rows to RFC-4180 CSV. UNKNOWN values export as empty
 * cells (never fabricated 0s).
 */
export function campaignsToCsv(rows: CsvExportRow[]): string {
  const headers = [
    'Campaign ID',
    'Campaign Name',
    'Marketplace',
    'State',
    'Targeting',
    'Start Date',
    'End Date',
    'Daily Budget',
    'Impressions',
    'Clicks',
    'Spend',
    'Sales',
    'ACOS',
    'ROAS',
  ];

  const lines = [headers.join(',')];
  for (const row of rows) {
    const cells = [
      row.campaign_id,
      row.name,
      row.marketplace_id,
      row.state,
      row.targeting_type ?? '',
      row.start_date ?? '',
      row.end_date ?? '',
      row.daily_budget === null ? '' : String(row.daily_budget),
      row.impressions === null ? '' : String(row.impressions),
      row.clicks === null ? '' : String(row.clicks),
      row.cost === null ? '' : String(row.cost),
      row.sales === null ? '' : String(row.sales),
      row.acos === null ? '' : row.acos.toFixed(4),
      row.roas === null ? '' : row.roas.toFixed(2),
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}
