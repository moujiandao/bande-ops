import 'server-only';
import { createHash } from 'node:crypto';
import { isReportDay, mapAdvertisedProductRows, reportCount, reportIdentifier, reportMoneyCents } from './advertised-product-rows';
import type { AdsApiClient } from './client';
import { decodeProductReportFile, requireSearchTermReport, requireUnfilteredProductReport } from './product-report-capture';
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

type VerifiedConsoleSnapshot = Omit<SearchSnapshot, 'terms'> & {
  terms: Array<SearchSnapshot['terms'][number] & { performance: SearchTermMetrics }>;
  performance_totals: SearchTermMetrics;
};

function termKey(term: string) {
  return term.trim().toLowerCase();
}

/** Publish measured daily API rows only after reconciling every term to the reviewed ad group. */
export function stageReconciledSearchTermReport({
  capture, reportId, snapshot, sellerAccountId, now,
}: {
  capture: Awaited<ReturnType<AdsApiClient['readExistingSearchTermReport']>>;
  reportId: string;
  snapshot: VerifiedConsoleSnapshot;
  sellerAccountId: string;
  now: number;
}) {
  const { start_date: startDate, end_date: endDate } = snapshot;
  const { metadata, configuration } = requireSearchTermReport(capture.report.metadata, { reportId, startDate, endDate });
  const generated = qualifiedTimestamp(metadata.generatedAt);
  if (capture.source !== 'production' || capture.profileId !== snapshot.profile_id ||
      capture.marketplaceId !== snapshot.marketplace_id || capture.profile.currencyCode !== 'USD' ||
      capture.profile.countryCode !== 'US' || capture.profile.timezone !== 'America/Los_Angeles' ||
      capture.profile.accountInfo?.type !== 'seller' || capture.profile.accountInfo.id !== sellerAccountId ||
      capture.profile.accountInfo.marketplaceStringId !== snapshot.marketplace_id ||
      !(generated >= Date.parse(productReportCutoffs(endDate).matureAfter) && generated <= now) ||
      (configuration.filters != null && (!Array.isArray(configuration.filters) || configuration.filters.length)) ||
      !['keywordId', 'keywordType', 'targeting', 'campaignBudgetCurrencyCode'].every(column =>
        Array.isArray(configuration.columns) && configuration.columns.includes(column))) {
    throw new Error('Search term report must be unfiltered, mature and scope-matched.');
  }

  const expected = new Map<string, {
    term: string;
    placementAsin?: string;
    console: SearchTermMetrics[];
    api: SearchTermMetrics[];
  }>();
  for (const row of snapshot.terms) {
    const key = termKey(row.term);
    const entry = expected.get(key) ?? { term: row.term, placementAsin: row.placementAsin, console: [], api: [] };
    if (entry.placementAsin !== row.placementAsin) throw new Error('Search term has ambiguous placement evidence.');
    entry.console.push(row.performance);
    expected.set(key, entry);
  }

  const rows = decodeProductReportFile(Buffer.from(capture.report.compressedBase64, 'base64'));
  if (rows.length !== capture.report.rowCount) throw new Error('Search term report row count differs from capture.');
  const seen = new Set<string>();
  const terms = rows.flatMap(row => {
    const adGroupId = reportIdentifier(row?.adGroupId);
    if (!adGroupId) throw new Error('Search term report has an invalid ad group.');
    if (adGroupId !== snapshot.ad_group_id) return [];
    const { date, searchTerm, keywordType, targeting } = row;
    const keywordId = reportIdentifier(row.keywordId);
    if (reportIdentifier(row.campaignId) !== snapshot.campaign_id || row.campaignBudgetCurrencyCode !== 'USD' ||
        !isReportDay(date) || date < startDate || date > endDate ||
        typeof searchTerm !== 'string' || !searchTerm.trim() || searchTerm.length > 500 ||
        !keywordId || typeof keywordType !== 'string' || !keywordType ||
        typeof targeting !== 'string' || targeting.length > 500 ||
        !reportCount(row.clicks)) throw new Error('Search term report contains an invalid selected ad-group row.');
    const identity = JSON.stringify([date, keywordId, keywordType, targeting, searchTerm]);
    if (seen.has(identity)) throw new Error('Search term report contains a duplicate day, target and term.');
    seen.add(identity);
    const spendCents = reportMoneyCents(row.cost);
    const salesCents = reportMoneyCents(row.sales7d);
    const purchases = reportCount(row.purchases7d);
    const entry = expected.get(termKey(searchTerm));
    if (!entry || spendCents === null || salesCents === null || purchases === null) {
      throw new Error('Search term report does not have matching terms and usable metrics.');
    }
    const performance = { spendCents, salesCents, purchases };
    entry.api.push(performance);
    return [{ term: entry.term, target: targeting,
      ...(entry.placementAsin && { placementAsin: entry.placementAsin }), performance }];
  });

  for (const entry of expected.values()) {
    const console = sumSearchTermMetrics(entry.console);
    if (!entry.api.length || !console || !equalSearchTermMetrics(console, sumSearchTermMetrics(entry.api))) {
      throw new Error('Search term API and Console metrics do not reconcile for every term.');
    }
  }
  const totals = sumSearchTermMetrics(terms.map(row => row.performance));
  if (!terms.length || !totals || !equalSearchTermMetrics(snapshot.performance_totals, totals)) {
    throw new Error('Search term report does not match the reconciled ad-group totals.');
  }
  return { ...snapshot, observed_at: new Date(generated).toISOString(), source: 'ads-api',
    captured_rows: terms.length, total_rows: terms.length, terms, performance_totals: totals };
}
