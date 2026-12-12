import type { DraftTarget } from './drafts';
import type { TargetEvidenceGroup } from './client';

export type SearchTermCandidate = {
  target: DraftTarget;
  adGroupId: string;
  startDate: string;
  endDate: string;
  capturedRows: number;
  totalRows: number;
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
  const seen = new Set<string>();
  let hasRecentCapture = false;
  for (const snapshot of snapshots) {
    const { ad_group_id: groupId, campaign_id: campaignId, start_date: startDate, end_date: endDate,
      observed_at: observedAt, captured_rows: capturedRows, total_rows: totalRows, terms, source } = snapshot;
    if (source !== 'ads-console' || typeof groupId !== 'string' || typeof campaignId !== 'string' ||
        byGroup.get(groupId) !== campaignId || !calendarDay(startDate) || !calendarDay(endDate) || startDate > endDate ||
        !positiveCount(capturedRows) || !positiveCount(totalRows) || capturedRows > totalRows ||
        !Array.isArray(terms) || terms.length !== capturedRows || typeof observedAt !== 'string') {
      return { state: 'unavailable' };
    }
    const observed = Date.parse(observedAt);
    if (!Number.isFinite(observed) || observed > now || observed < Date.parse(endDate)) return { state: 'unavailable' };
    if (now - Date.parse(endDate) >= SEARCH_TERM_LOOKBACK) continue;

    hasRecentCapture = true;
    const observations = terms.filter(term => !isSearchTermTotal(term?.term, term?.target, totalRows));
    for (const term of observations) {
      const target = asSearchTermTarget(term);
      if (!target) continue;
      const id = JSON.stringify([groupId, target.type, target.value.toLowerCase()]);
      if (seen.has(id)) continue;
      seen.add(id);
      if (candidates.length < MAX_CANDIDATES) candidates.push({ target, adGroupId: groupId, startDate, endDate, capturedRows: observations.length, totalRows });
    }
  }
  if (candidates.length) return { state: 'ready', candidates, ...(seen.size > candidates.length && { truncated: true }) };
  return { state: hasRecentCapture ? 'unavailable' : 'stale' };
}
