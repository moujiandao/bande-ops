import 'server-only';
import { createHash } from 'node:crypto';
import type { AdsApiClient, CaptureAccount } from './client';
import { mapAdvertisedProductRows, reportIdentifier } from './advertised-product-rows';
import { decodeProductReportFile } from './product-report-capture';
import { productReportCutoffs } from './product-report-sync';
import { readProductReport } from './product-report-snapshot';
import { DEFAULT_MARKETPLACE } from './types';
import { parseV3Campaign } from './v3';
import { linkCapturedMembership } from './v3-membership';

type Membership = Awaited<ReturnType<AdsApiClient['readMembershipPages']>>;
type CapturedReport = Awaited<ReturnType<AdsApiClient['readExistingProductReport']>>;
type ConsoleEvidence = {
  campaignReference: string;
  observedAt: string;
  periods: Array<{ range: string; timeInBudget: string }>;
};
type CampaignCrosswalk = {
  profileId: string;
  marketplaceId: string;
  apiCampaignId: string;
  apiAdGroupId: string;
  consoleCampaignId: string;
  adId: string;
  reportId: string;
  reportSha256: string;
};
type Reconciliation = {
  result: { status: string; matchedAds: number; matchedCampaigns: number; matchedMetrics: number };
  crosswalk: { adId: string };
  selection: { scope: { profileId: string; marketplaceId: string; startDate: string; endDate: string;
    currency: string; attributionBasis: string; reportTimezone: string } };
};

const DAY = 86_400_000;
const SCOPE = { currency: 'USD', attributionBasis: '7-day click', reportTimezone: 'America/Los_Angeles' };

function timestamp(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    ? Date.parse(value) : NaN;
}

function calendarDay(value: string) {
  const instant = Date.parse(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value;
}

export class BudgetEvidenceError extends Error {}

function assertEvidence(condition: unknown, message: string): asserts condition {
  if (!condition) throw new BudgetEvidenceError(message);
}

/** Stage only the selected campaign and retain the report's original generation. */
export function stageCapturedBudget({
  account, membership, capture, consoleEvidence, reconciliation, crosswalk, selection, now,
}: {
  account: CaptureAccount;
  membership: Membership;
  capture: CapturedReport;
  consoleEvidence: ConsoleEvidence;
  reconciliation: Reconciliation;
  crosswalk: CampaignCrosswalk;
  selection: { campaignId: string; consoleCampaignId: string; reportId: string };
  now: number;
}) {
  const marketplaceId = DEFAULT_MARKETPLACE.id;
  assertEvidence(account.source === 'production' && [membership, capture].every(value =>
    value.source === account.source && value.profileId === account.profileId && value.marketplaceId === marketplaceId &&
    value.profile.accountInfo?.id === account.sellerAccountId && value.profile.timezone === SCOPE.reportTimezone &&
    value.profile.countryCode === DEFAULT_MARKETPLACE.countryCode && value.profile.currencyCode === SCOPE.currency &&
    value.profile.accountInfo?.type === 'seller' && value.profile.accountInfo.marketplaceStringId === marketplaceId
  ), 'Source captures differ from the approved US Ads account.');

  const evidenceScope = reconciliation.selection.scope;
  const metadata = capture.report.metadata;
  const { startDate, endDate } = evidenceScope;
  assertEvidence(reconciliation.result.status === 'matched' && reconciliation.result.matchedAds > 0 &&
    reconciliation.result.matchedCampaigns > 0 && reconciliation.result.matchedMetrics >= 2 &&
    evidenceScope.profileId === account.profileId && evidenceScope.marketplaceId === marketplaceId &&
    evidenceScope.attributionBasis === SCOPE.attributionBasis && evidenceScope.currency === SCOPE.currency &&
    evidenceScope.reportTimezone === SCOPE.reportTimezone && metadata.reportId === selection.reportId &&
    metadata.startDate === startDate && metadata.endDate === endDate && calendarDay(startDate) && calendarDay(endDate) &&
    metadata.status === 'COMPLETED' && startDate <= endDate, 'Report and Console reconciliation scope do not match.');

  const config = metadata.configuration as Record<string, unknown>;
  assertEvidence(config?.reportTypeId === 'spAdvertisedProduct' && config.adProduct === 'SPONSORED_PRODUCTS' &&
    config.timeUnit === 'DAILY' && config.format === 'GZIP_JSON' &&
    Array.isArray(config.groupBy) && config.groupBy.length === 1 && config.groupBy[0] === 'advertiser' &&
    (config.filters == null || (Array.isArray(config.filters) && config.filters.length === 0)),
  'An unfiltered daily Advertised Product report is required.');

  const generated = timestamp(metadata.generatedAt);
  const membershipAt = timestamp(membership.finishedAt);
  const consoleAt = timestamp(consoleEvidence.observedAt);
  const { windowClosedAt, matureAfter } = productReportCutoffs(endDate);
  assertEvidence(generated >= Date.parse(matureAfter) && generated <= now &&
    membershipAt >= Date.parse(windowClosedAt) && membershipAt <= now &&
    consoleAt >= Date.parse(windowClosedAt) && consoleAt <= now,
  'Report maturity, membership or Console observation time is invalid.');

  assertEvidence(crosswalk.profileId === account.profileId && crosswalk.marketplaceId === marketplaceId &&
    crosswalk.apiCampaignId === selection.campaignId && crosswalk.consoleCampaignId === selection.consoleCampaignId &&
    crosswalk.adId === reconciliation.crosswalk.adId && crosswalk.reportId === selection.reportId &&
    consoleEvidence.campaignReference === crosswalk.consoleCampaignId,
  'Console budget evidence is not tied to the reconciled campaign and report.');
  const budgetPeriods = consoleEvidence.periods.map(({ range, timeInBudget }) => {
    const [first, last, extra] = range.split('/');
    const match = /^(\d{1,3}(?:\.\d+)?)%$/.exec(timeInBudget);
    const percentTimeInBudget = match ? Number(match[1]) : NaN;
    assertEvidence(extra === undefined && calendarDay(first) && calendarDay(last) &&
      first >= startDate && last <= endDate && first <= last && percentTimeInBudget <= 100, 'Invalid dated Amazon budget period.');
    return { startDate: first, endDate: last, percentTimeInBudget };
  }).sort((a, b) => a.startDate.localeCompare(b.startDate));
  assertEvidence(budgetPeriods.length > 0 && budgetPeriods.every((period, i) =>
    !i || period.startDate > budgetPeriods[i - 1].endDate), 'Budget evidence is empty or overlaps.');

  assertEvidence(['ENABLED', 'PAUSED', 'ARCHIVED'].every(state =>
    (membership.stateFilter as readonly string[]).includes(state)), 'The membership capture does not cover all states.');
  const linked = linkCapturedMembership(membership, { marketplaceId, catalog: [], catalogCoversSellerSkus: false });
  const ads = linked?.filter(ad => ad.campaignId === selection.campaignId) ?? [];
  const byId = new Map(ads.map(ad => [ad.adId, ad]));
  assertEvidence(byId.get(crosswalk.adId)?.groupId === crosswalk.apiAdGroupId && ads.every(ad => ad.sku !== null &&
    ad.adState !== null && ad.adGroupState !== null && ad.campaignState === 'enabled'),
  'The reconciled ad and its campaign membership are incomplete.');
  const advertisedSkus = [...new Set(ads.filter(ad =>
    ad.adState === 'enabled' && ad.adGroupState === 'enabled').map(ad => ad.sku))].sort();
  assertEvidence(advertisedSkus.length > 0, 'The campaign has no enabled products.');

  const matchingCampaigns = membership.campaigns.flatMap(page =>
    (page as { campaigns: unknown[] }).campaigns.map(parseV3Campaign)).filter(row => row.campaignId === selection.campaignId);
  const [campaign] = matchingCampaigns;
  const dailyBudgetCents = Math.round((campaign?.dailyBudget ?? 0) * 100);
  assertEvidence(matchingCampaigns.length === 1 && campaign.state === 'enabled' &&
    typeof campaign.name === 'string' && campaign.name.trim() &&
    Number.isSafeInteger(dailyBudgetCents) && dailyBudgetCents > 0 &&
    Math.abs((campaign.dailyBudget ?? 0) * 100 - dailyBudgetCents) < 1e-6, 'The campaign daily budget is unusable.');

  const compressed = Buffer.from(capture.report.compressedBase64, 'base64');
  assertEvidence(createHash('sha256').update(compressed).digest('hex') === crosswalk.reportSha256,
    'The report bytes differ from the reconciled capture.');
  const rows = decodeProductReportFile(compressed);
  assertEvidence(rows.length === capture.report.rowCount && rows.every(row => {
    const rowCampaign = reportIdentifier(row?.campaignId);
    const rowAd = reportIdentifier(row?.adId);
    return rowCampaign && rowAd && (rowCampaign === selection.campaignId) === byId.has(rowAd);
  }), 'The report and campaign membership disagree about ad identity.');
  const selected = rows.filter(row => reportIdentifier(row.campaignId) === selection.campaignId);
  assertEvidence(selected.some(row => reportIdentifier(row.adId) === crosswalk.adId) && selected.every(row => {
    const rowAd = reportIdentifier(row.adId);
    const ad = rowAd && byId.get(rowAd);
    return ad && reportIdentifier(row.adGroupId) === ad.groupId && row.advertisedSku === ad.sku;
  }), 'The reported SKU and ad-group links do not match the capture.');
  const mapping = mapAdvertisedProductRows(selected, { profileId: account.profileId, marketplaceId, startDate, endDate });
  assertEvidence(mapping.state === 'normalized', 'The campaign report rows are incomplete.');

  const core = {
    marketplace_id: marketplaceId, profile_id: account.profileId, source: account.source, status: 'complete',
    start_date: startDate, end_date: endDate, currency: SCOPE.currency, attribution_basis: SCOPE.attributionBasis,
    window_closed_at: windowClosedAt, mature_after: matureAfter, synced_at: new Date(generated).toISOString(),
    expires_at: new Date(generated + DAY).toISOString(),
  };
  const report = readProductReport({ ...core, observations: mapping.observations }, { marketplaceId, profileId: account.profileId }, now);
  assertEvidence((report.state === 'current' || report.state === 'stale') && report.mature, 'The campaign report is invalid.');
  const totals = { costCents: 0, salesCents: 0, purchases: 0 };
  for (const day of mapping.observations) {
    assertEvidence(day.costCents !== null && day.salesCents !== null && day.purchases !== null,
      'Unknown report metrics cannot qualify a campaign.');
    totals.costCents += day.costCents;
    totals.salesCents += day.salesCents;
    totals.purchases += day.purchases;
  }
  assertEvidence(Object.values(totals).every(Number.isSafeInteger), 'Campaign totals are out of range.');
  return {
    ...core,
    campaigns: [{
      campaignId: campaign.campaignId, name: campaign.name, state: campaign.state, dailyBudgetCents, ...totals,
      budgetSignal: 'amazon-time-in-budget', budgetPeriods, membershipComplete: true, advertisedSkus,
    }],
  };
}
