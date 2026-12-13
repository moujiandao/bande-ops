import type { DraftTarget } from './drafts';
import type { TargetEvidenceGroup } from './client';

export type SearchTermMetrics = { spendCents: number; salesCents: number; purchases: number };

export const searchTermSourceLabels = { 'ads-console': 'Ads Console', 'ads-api': 'Ads API' } as const;

export type SearchTermCandidate = {
  source: keyof typeof searchTermSourceLabels;
  target: DraftTarget;
  adGroupId: string;
  startDate: string;
  endDate: string;
  capturedRows: number;
  totalRows: number;
  performance?: SearchTermMetrics;
};

export type SearchTermObservations =
  | { state: 'unavailable' | 'missing' | 'stale' }
  | { state: 'ready'; candidates: SearchTermCandidate[]; truncated?: true };

const SEARCH_TERM_LOOKBACK = 65 * 86_400_000;
const MAX_CANDIDATES = 50;

function calendarDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

function positiveCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function readMetrics(value: unknown): SearchTermMetrics | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { spendCents, salesCents, purchases } = value as Record<string, unknown>;
  if (typeof spendCents !== 'number' || typeof salesCents !== 'number' || typeof purchases !== 'number' ||
      ![spendCents, salesCents, purchases].every(metric => Number.isSafeInteger(metric) && metric >= 0)) return null;
  return { spendCents, salesCents, purchases };
}

export function sumSearchTermMetrics(rows: readonly SearchTermMetrics[]): SearchTermMetrics | null {
  const total = { spendCents: 0, salesCents: 0, purchases: 0 };
  for (const row of rows) {
    total.spendCents += row.spendCents;
    total.salesCents += row.salesCents;
    total.purchases += row.purchases;
  }
  return Object.values(total).every(Number.isSafeInteger) ? total : null;
}

export function equalSearchTermMetrics(a: SearchTermMetrics, b: SearchTermMetrics | null): boolean {
  return b !== null && a.spendCents === b.spendCents && a.salesCents === b.salesCents && a.purchases === b.purchases;
}

function reconciledPerformance(rows: readonly Record<string, unknown>[], totals: unknown): SearchTermMetrics[] | null {
  const expected = readMetrics(totals);
  if (!expected) return null;
  const metrics = rows.map(row => readMetrics(row?.performance));
  if (!metrics.every(row => row !== null)) return null;
  return equalSearchTermMetrics(expected, sumSearchTermMetrics(metrics)) ? metrics : null;
}

function prioritize(a: SearchTermCandidate, b: SearchTermCandidate) {
  if (!a.performance || !b.performance) return 0;
  return b.performance.purchases - a.performance.purchases ||
    b.performance.salesCents - a.performance.salesCents || a.performance.spendCents - b.performance.spendCents;
}

/** The Console grid pins its aggregate row inside the same row collection. */
export function isSearchTermTotal(term: unknown, target: unknown, totalRows: number): boolean {
  if (typeof term !== 'string' || typeof target !== 'string' || target.trim() !== '') return false;
  const match = /^total:\s*([0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/i.exec(term.trim());
  return !!match && Number(match[1].replaceAll(',', '')) === totalRows;
}

export function asSearchTermTarget(raw: unknown): DraftTarget | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !('term' in raw) || typeof raw.term !== 'string') return null;
  const term = raw.term.trim();
  if (!term || term.length > 200 || /[\p{Cc}\p{Cf}]/u.test(term)) return null;
  if ('placementAsin' in raw) {
    const asin = typeof raw.placementAsin === 'string' ? raw.placementAsin.toUpperCase() : '';
    if (!/^[A-Z0-9]{10}$/.test(asin) || term.toUpperCase() !== asin) return null;
    return { type: 'asin', value: asin };
  }
  return { type: 'exact', value: term };
}

export function readSearchTermObservations(
  snapshots: readonly Record<string, unknown>[], groups: readonly TargetEvidenceGroup[], now: number,
): SearchTermObservations {
  if (!snapshots.length) return { state: 'missing' };
  const byGroup = new Map(groups.map(group => [group.adGroupId, group.campaignId]));
  const candidates: SearchTermCandidate[] = [];
  const shownGroups = new Set<string>();
  let matched = 0;
  let hasRecentCapture = false;
  for (const snapshot of snapshots) {
    const { ad_group_id: groupId, campaign_id: campaignId, start_date: startDate, end_date: endDate,
      observed_at: observedAt, captured_rows: capturedRows, total_rows: totalRows, terms, source } = snapshot;
    if ((source !== 'ads-console' && source !== 'ads-api') || typeof groupId !== 'string' || typeof campaignId !== 'string' ||
        byGroup.get(groupId) !== campaignId || !calendarDay(startDate) || !calendarDay(endDate) || startDate > endDate ||
        !positiveCount(capturedRows) || !positiveCount(totalRows) || capturedRows > totalRows ||
        !Array.isArray(terms) || terms.length !== capturedRows || typeof observedAt !== 'string') {
      return { state: 'unavailable' };
    }
    const observed = Date.parse(observedAt);
    if (!Number.isFinite(observed) || observed > now || observed < Date.parse(endDate)) return { state: 'unavailable' };
    if (now - Date.parse(endDate) >= SEARCH_TERM_LOOKBACK) continue;

    hasRecentCapture = true;
    if (shownGroups.has(groupId)) continue;
    const observations = source === 'ads-api' ? terms : terms.filter(term => !isSearchTermTotal(term?.term, term?.target, totalRows));
    const performance = observations.length === totalRows ? reconciledPerformance(observations, snapshot.performance_totals) : null;
    if (source === 'ads-api' && !performance) return { state: 'unavailable' };
    const byTarget = new Map<string, { target: DraftTarget; metrics: SearchTermMetrics[] }>();
    observations.forEach((term, index) => {
      const target = asSearchTermTarget(term);
      if (!target) return;
      const id = JSON.stringify([target.type, target.value.toLowerCase()]);
      const entry = byTarget.get(id) ?? { target, metrics: [] };
      if (performance) entry.metrics.push(performance[index]);
      byTarget.set(id, entry);
    });

    if (!byTarget.size) continue;
    shownGroups.add(groupId);
    const groupCandidates = [...byTarget.values()].map(({ target, metrics }): SearchTermCandidate => {
      const totals = performance && sumSearchTermMetrics(metrics);
      return {
        target, source, adGroupId: groupId, startDate, endDate, capturedRows: observations.length, totalRows,
        ...(totals && { performance: totals }),
      };
    });
    if (performance) groupCandidates.sort(prioritize);
    matched += groupCandidates.length;
    candidates.push(...groupCandidates.slice(0, MAX_CANDIDATES - candidates.length));
  }
  if (candidates.length) return { state: 'ready', candidates, ...(matched > candidates.length && { truncated: true }) };
  return { state: hasRecentCapture ? 'unavailable' : 'stale' };
}
