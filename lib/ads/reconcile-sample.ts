import { DEFAULT_MARKETPLACE, type CampaignState } from './types';

interface Scope {
  profileId: string;
  marketplaceId: string;
  startDate: string;
  endDate: string;
  currency: string;
  attributionBasis: string;
  reportTimezone: string;
}

interface Membership {
  adId: string;
  sku: string | null;
  campaignId: string | null;
  adGroupId: string | null;
  state: CampaignState | null;
}

interface SkuTotals {
  sku: string;
  spendCents: number | null;
  attributedSalesCents: number | null;
}

/** Inputs have already been decoded by their respective source adapters. */
export interface AdsSample {
  source: 'ads-api' | 'seller-central';
  scope: Scope;
  membershipObservedAt: string;
  membershipComplete: boolean;
  reportComplete: boolean;
  reportGeneratedAt: string | null;
  membership: readonly Membership[];
  campaigns: ReadonlyArray<{ campaignId: string; state: CampaignState | null }>;
  totals: readonly SkuTotals[];
}

export interface AdsSampleSelection {
  scope: Scope;
  /** An agreed interval during which membership and lifecycle were compared. */
  membershipStart: string;
  membershipEnd: string;
  /** Attribution cutoff established from the verified report calendar and basis. */
  reportMatureAfter: string;
  skus: readonly string[];
}

type Check = 'scope' | 'membership' | 'campaign state' | 'spend' | 'attributed sales';
interface Finding {
  check: Check;
  key: string;
  status: 'mismatch' | 'unverified';
  reason: string;
  apiCents?: number;
  sellerCentralCents?: number;
}

const fields = ['profileId', 'marketplaceId', 'startDate', 'endDate', 'currency', 'attributionBasis', 'reportTimezone'] as const;

function day(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function timestamp(value: string | null): number {
  return value && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value) && day(value.slice(0, 10))
    ? Date.parse(value) : NaN;
}

function index<T>(rows: readonly T[], id: (row: T) => string): Map<string, T> | null {
  const result = new Map<string, T>();
  for (const row of rows) {
    const key = id(row);
    if (!key.trim() || result.has(key)) return null;
    result.set(key, row);
  }
  return result;
}

function knownState(value: CampaignState | null | undefined): value is CampaignState {
  return value === 'enabled' || value === 'paused' || value === 'archived';
}

function knownCents(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Compare scoped sample evidence. Missing evidence cannot certify a match. */
export function reconcileAdsSample(selection: AdsSampleSelection, api: AdsSample, seller: AdsSample) {
  const findings: Finding[] = [];
  let matchedAds = 0;
  let matchedCampaigns = 0;
  let matchedMetrics = 0;
  let matchedAbsences = 0;
  const chosen = new Set(selection.skus);
  const { scope } = selection;
  const record = (check: Check, key: string, status: Finding['status'], reason: string) =>
    findings.push({ check, key, status, reason });
  const result = () => ({
    status: findings.some(item => item.status === 'mismatch') ? 'mismatch' as const :
      findings.length ? 'unverified' as const : 'matched' as const,
    matchedAds, matchedCampaigns, matchedMetrics, matchedAbsences, findings,
  });

  if (!chosen.size || chosen.size !== selection.skus.length || selection.skus.some(sku => !sku.trim()) ||
      fields.some(field => !scope[field].trim()) || !day(scope.startDate) || !day(scope.endDate) ||
      scope.startDate > scope.endDate || scope.marketplaceId !== DEFAULT_MARKETPLACE.id || scope.currency !== 'USD' ||
      api.source !== 'ads-api' || seller.source !== 'seller-central' ||
      fields.some(field => api.scope[field] !== scope[field] || seller.scope[field] !== scope[field])) {
    record('scope', 'sample', 'unverified', 'The two sources must match the declared profile, marketplace, dates, currency, attribution and report timezone.');
    return result();
  }

  const start = timestamp(selection.membershipStart);
  const end = timestamp(selection.membershipEnd);
  const observations = [api.membershipObservedAt, seller.membershipObservedAt].map(timestamp);
  const apiAds = index(api.membership, row => row.adId);
  const sellerAds = index(seller.membership, row => row.adId);
  if (!apiAds || !sellerAds || !api.membershipComplete || !seller.membershipComplete ||
      !Number.isFinite(start) || !Number.isFinite(end) || start > end ||
      observations.some(value => !Number.isFinite(value) || value < start || value > end) ||
      [...api.membership, ...seller.membership].some(row => !row.sku?.trim())) {
    record('membership', 'sample', 'unverified', 'Membership is incomplete, unresolved, duplicated or outside the agreed observation interval.');
  } else {
    const memberships = [...api.membership, ...seller.membership];
    const observedSkus = new Set(memberships.map(row => row.sku));
    matchedAbsences = selection.skus.filter(sku => !observedSkus.has(sku)).length;
    const ads = new Set(memberships
      .filter(row => row.sku !== null && chosen.has(row.sku)).map(row => row.adId));
    const campaignIds = new Set<string>();
    for (const id of ads) {
      const left = apiAds.get(id);
      const right = sellerAds.get(id);
      if (!left || !right) {
        record('membership', id, 'mismatch', 'The product ad appears in only one complete membership list.');
      } else if (!left.campaignId?.trim() || !right.campaignId?.trim() || !left.adGroupId?.trim() || !right.adGroupId?.trim() ||
          !knownState(left.state) || !knownState(right.state)) {
        record('membership', id, 'unverified', 'An ad state or parent identity is missing.');
      } else if (left.sku !== right.sku || left.campaignId !== right.campaignId || left.adGroupId !== right.adGroupId || left.state !== right.state) {
        record('membership', id, 'mismatch', 'SKU, campaign, ad group or product-ad state differs.');
      } else {
        matchedAds++;
      }
      for (const row of [left, right]) {
        if (row?.campaignId?.trim()) campaignIds.add(row.campaignId);
      }
    }
    if (!ads.size) record('membership', 'sample', 'unverified', 'The sample needs an advertised product to verify membership and campaign state.');
    const leftCampaigns = index(api.campaigns, row => row.campaignId);
    const rightCampaigns = index(seller.campaigns, row => row.campaignId);
    if (!leftCampaigns || !rightCampaigns) {
      record('campaign state', 'sample', 'unverified', 'Campaign identities are missing or repeated.');
    } else {
      for (const id of campaignIds) {
        const left = leftCampaigns.get(id)?.state;
        const right = rightCampaigns.get(id)?.state;
        if (!knownState(left) || !knownState(right)) record('campaign state', id, 'unverified', 'A campaign state is missing.');
        else if (left !== right) record('campaign state', id, 'mismatch', 'Campaign states differ.');
        else matchedCampaigns++;
      }
    }
  }

  const apiTotals = index(api.totals, row => row.sku);
  const sellerTotals = index(seller.totals, row => row.sku);
  const matureAfter = timestamp(selection.reportMatureAfter);
  const earliestCutoff = Date.parse(scope.endDate) + 86_400_000;
  const generated = [api.reportGeneratedAt, seller.reportGeneratedAt].map(timestamp);
  const maturityVerified = Number.isFinite(matureAfter) && matureAfter >= earliestCutoff &&
    generated.every(time => Number.isFinite(time) && time >= matureAfter);
  for (const [check, field] of [['spend', 'spendCents'], ['attributed sales', 'attributedSalesCents']] as const) {
    if (!apiTotals || !sellerTotals || !api.reportComplete || !seller.reportComplete) {
      record(check, 'sample', 'unverified', 'An input report is incomplete or has missing or repeated SKU identities.');
      continue;
    }
    if (!maturityVerified) {
      record(check, 'sample', 'unverified', 'Both reports must be generated after the verified attribution cutoff.');
      continue;
    }
    for (const sku of chosen) {
      const left = apiTotals.get(sku)?.[field];
      const right = sellerTotals.get(sku)?.[field];
      if (!knownCents(left) || !knownCents(right)) record(check, sku, 'unverified', 'An amount is missing or unknown.');
      else if (left !== right) findings.push({
        check, key: sku, status: 'mismatch', reason: 'The amounts differ.', apiCents: left, sellerCentralCents: right,
      });
      else matchedMetrics++;
    }
  }
  return result();
}
