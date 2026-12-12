import 'server-only';
import { createHash } from 'node:crypto';
import { mapAdvertisedProductRows, reportIdentifier } from './advertised-product-rows';
import type { AdsApiClient } from './client';
import { decodeProductReportFile, requireUnfilteredProductReport } from './product-report-capture';
import { productReportCutoffs } from './product-report-sync';
import type { stageObservedSearchTerms } from './search-term-capture';
import { equalSearchTermMetrics, isSearchTermTotal, sumSearchTermMetrics, type SearchTermMetrics } from './search-term-observations';

type SearchSnapshot = ReturnType<typeof stageObservedSearchTerms>;
type Aggregate = { date: string; scope: string; spend: string; sales: string; orders: string };

function metricsFromConsole(value: unknown): SearchTermMetrics {
  if (!value || typeof value !== 'object') throw new Error('Missing Console metrics.');
  const row = value as Record<string, unknown>;
  const values = ['spend', 'sales', 'orders'].map((field, index) => {
    const displayed = row[field];
    if (displayed === '—' || displayed === '-') return 0;
    const format = index === 2 ? /^(?:\d+|\d{1,3}(?:,\d{3})+)$/ : /^\$(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/;
    if (typeof displayed !== 'string' || !format.test(displayed)) throw new Error('Invalid Console metric.');
    const numeric = Number(displayed.replace(/[^0-9]/g, ''));
    if (!Number.isSafeInteger(numeric)) throw new Error('Console metric is out of range.');
    return numeric;
  });
  return { spendCents: values[0], salesCents: values[1], purchases: values[2] };
}

function qualifiedTimestamp(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  return Date.parse(value);
}

/** Verify complete ad-group totals. A matched total never assigns a term to an individual SKU. */
export function reconcileCompleteSearchTerms({
  archive, dateCheck, snapshot, capture, receipt, now,
}: {
  archive: { observedAt: string; capture: { scope: string; date: string; rows: Array<Record<string, unknown>>; totals: unknown } };
  dateCheck: { restored: Aggregate; ads: Aggregate };
  snapshot: SearchSnapshot;
  capture: Awaited<ReturnType<AdsApiClient['readExistingProductReport']>>;
  receipt: { reportId: string; reportSha256: string; consoleCampaignId: string; consoleAdGroupId: string };
  now: number;
}) {
  const { start_date: startDate, end_date: endDate, profile_id: profileId, marketplace_id: marketplaceId } = snapshot;
  const adScope = `/campaign-manager/sp/campaigns/${receipt.consoleCampaignId}/ad-groups/${receipt.consoleAdGroupId}/ads`;
  if (snapshot.captured_rows !== snapshot.total_rows ||
      dateCheck.restored.scope !== archive.capture.scope || dateCheck.ads.scope !== adScope ||
      dateCheck.restored.date !== archive.capture.date || dateCheck.ads.date !== archive.capture.date) {
    throw new Error('Only a complete, scope-matched search-term capture can reconcile.');
  }

  const expected = metricsFromConsole(archive.capture.totals);
  const terms = archive.capture.rows.filter(row => !isSearchTermTotal(row.customerSearchTerm, row.target, snapshot.total_rows));
  const performance = terms.map(metricsFromConsole);
  if (terms.length !== snapshot.total_rows ||
      !equalSearchTermMetrics(expected, sumSearchTermMetrics(performance)) ||
      !equalSearchTermMetrics(expected, metricsFromConsole(dateCheck.restored)) ||
      !equalSearchTermMetrics(expected, metricsFromConsole(dateCheck.ads))) {
    throw new Error('Console search-term rows do not reconcile to the ad-group totals.');
  }

  const metadata = requireUnfilteredProductReport(capture.report.metadata, { reportId: receipt.reportId, startDate, endDate });
  const cutoff = Date.parse(productReportCutoffs(endDate).matureAfter);
  const generated = qualifiedTimestamp(metadata.generatedAt);
  const observed = qualifiedTimestamp(archive.observedAt);
  if (capture.profileId !== profileId || capture.marketplaceId !== marketplaceId || capture.source !== 'production' ||
      capture.profile.timezone !== 'America/Los_Angeles' ||
      !(generated >= cutoff && observed >= generated && observed <= now)) {
    throw new Error('Search-term comparison requires a mature, scope-matched report.');
  }
  const bytes = Buffer.from(capture.report.compressedBase64, 'base64');
  if (createHash('sha256').update(bytes).digest('hex') !== receipt.reportSha256) {
    throw new Error('Search-term comparison report differs from the reviewed receipt.');
  }
  const rows = decodeProductReportFile(bytes).filter(row =>
    reportIdentifier(row.campaignId) === snapshot.campaign_id && reportIdentifier(row.adGroupId) === snapshot.ad_group_id);
  const mapped = mapAdvertisedProductRows(rows, { startDate, endDate, profileId, marketplaceId });
  if (mapped.state !== 'normalized') throw new Error('The ad-group report has no usable product observations.');
  const api = sumSearchTermMetrics(mapped.observations.map(row => {
    if (row.costCents === null || row.salesCents === null || row.purchases === null) throw new Error('Unknown report metrics.');
    return { spendCents: row.costCents, salesCents: row.salesCents, purchases: row.purchases };
  }));
  if (!equalSearchTermMetrics(expected, api)) throw new Error('Console search terms do not reconcile to Advertised Product totals.');
  return { totals: expected, performance };
}
