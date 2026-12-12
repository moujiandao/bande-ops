import type { AdsApiClient, TargetEvidenceCollection, TargetEvidenceGroup } from './client';
import type { CoverageSnapshot } from './coverage-snapshot';

const collections = ['keywords', 'targetingClauses', 'negativeKeywords', 'negativeTargetingClauses',
  'campaignNegativeKeywords', 'campaignNegativeTargetingClauses'] as const satisfies readonly TargetEvidenceCollection[];

export type ExistingDraftTarget = {
  id: string;
  campaignId: string;
  adGroupId: string | null;
  kind: 'Keyword' | 'Product target' | 'Negative keyword' | 'Negative product target';
  value: string;
  detail: string;
  state: 'Enabled' | 'Paused';
};

export type DraftTargetEvidence =
  | { state: 'unavailable' | 'no-enabled-ads' }
  | { state: 'ready'; observedAt: string; coverageAt: string; targets: ExistingDraftTarget[]; total: number };

export function targetGroupsForSku(sku: string, snapshot: CoverageSnapshot): TargetEvidenceGroup[] | null {
  if (snapshot.state !== 'current') return null;
  const groups = new Map<string, string>();
  for (const ad of snapshot.memberships) {
    if (ad.sku !== null && ad.sku !== sku) continue;
    const states = [ad.adState, ad.adGroupState, ad.campaignState];
    if (states.some(state => state === 'paused' || state === 'archived')) continue;
    if (ad.sku === null || states.includes(null) ||
        !('groupId' in ad) || !('campaignId' in ad) ||
        typeof ad.groupId !== 'string' || !/^[1-9]\d*$/.test(ad.groupId) ||
        typeof ad.campaignId !== 'string' || !/^[1-9]\d*$/.test(ad.campaignId)) return null;
    const campaign = groups.get(ad.groupId);
    if (campaign && campaign !== ad.campaignId) return null;
    groups.set(ad.groupId, ad.campaignId);
  }
  return [...groups].map(([adGroupId, campaignId]) => ({ adGroupId, campaignId }));
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid targeting record.');
  return value as Record<string, unknown>;
}

function label(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > 300) throw new Error('Invalid targeting label.');
  return value;
}

function mapTarget(data: unknown, collection: TargetEvidenceCollection): ExistingDraftTarget {
  const row = record(data);
  const campaignLevel = collection.startsWith('campaign');
  const negative = collection.toLowerCase().includes('negative');
  const keyword = collection.toLowerCase().includes('keyword');
  if (row.state !== 'ENABLED' && row.state !== 'PAUSED') throw new Error('Unrecognized targeting state.');
  const id = label(keyword ? row.keywordId : row.targetId);
  const campaignId = label(row.campaignId);
  const adGroupId = campaignLevel ? null : label(row.adGroupId);
  const state = row.state === 'ENABLED' ? 'Enabled' : 'Paused';

  if (keyword) return {
    id: `${collection}:${id}`, campaignId, adGroupId, state,
    kind: negative ? 'Negative keyword' : 'Keyword', value: label(row.keywordText), detail: label(row.matchType),
  };
  if (!Array.isArray(row.expression) || row.expression.length === 0) throw new Error('Missing product target expression.');
  const expressions = row.expression.map(item => {
    const term = record(item);
    const type = label(term.type);
    return term.value == null ? type : `${type} ${label(term.value)}`;
  });
  return {
    id: `${collection}:${id}`, campaignId, adGroupId, state, kind: negative ? 'Negative product target' : 'Product target',
    value: expressions.join(', '), detail: typeof row.expressionType === 'string' ? row.expressionType : '',
  };
}

export function normalizeDraftTargetEvidence(capture: Awaited<ReturnType<AdsApiClient['readTargetEvidencePages']>>, coverageAt: string): DraftTargetEvidence {
  const targets = collections.flatMap(collection => {
    const pages = capture.lists[collection];
    if (!pages?.length) throw new Error('Incomplete targeting evidence.');
    return pages.flatMap(raw => {
      const rows = record(raw)[collection];
      if (!Array.isArray(rows)) throw new Error('Incomplete targeting evidence page.');
      return rows.map(row => mapTarget(row, collection));
    });
  });
  return { state: 'ready', observedAt: capture.observedAt, coverageAt, targets: targets.slice(0, 100), total: targets.length };
}
