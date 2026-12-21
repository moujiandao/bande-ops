import 'server-only';
import { isReportDay, reportCount, reportIdentifier, reportMoneyCents } from './advertised-product-rows';
import { assertExpectedProductReport, type ExpectedProductReport } from './product-report-capture';
import { productReportCutoffs } from './product-report-sync';
import { resolveTargetBid, targetKey, type CurrentTarget, type TargetHistory, type TargetKind } from './target-review';

export function assertTargetReports(reports: ExpectedProductReport[]) {
  if (!Array.isArray(reports) || !reports.length || reports.length > 6) throw new Error('Invalid target report count.');
  const ids = new Set<string>();
  let end = '';
  for (const report of [...reports].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    if (typeof report.reportId !== 'string' || !isReportDay(report.startDate) || !isReportDay(report.endDate)) {
      throw new Error('Invalid target report configuration.');
    }
    assertExpectedProductReport(report);
    if (ids.has(report.reportId) || report.startDate <= end ||
        Date.parse(report.endDate) - Date.parse(report.startDate) > 30 * 86_400_000) {
      throw new Error('Repeated, overlapping or oversized target reports.');
    }
    ids.add(report.reportId);
    end = report.endDate;
  }
}

function reportKind(type: unknown): TargetKind {
  if (type === 'TARGETING_EXPRESSION_PREDEFINED') return 'Automatic';
  if (type === 'TARGETING_EXPRESSION') return 'Product';
  if (type === 'EXACT' || type === 'BROAD' || type === 'PHRASE') return 'Keyword';
  return 'Unknown';
}

export function normalizeTargetReport(
  { startDate, endDate }: Pick<ExpectedProductReport, 'startDate' | 'endDate'>,
  rows: Record<string, unknown>[], generatedAt: unknown,
): TargetHistory {
  if (!rows.length || rows.length > 100_000 || typeof generatedAt !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(generatedAt) ||
      !isReportDay(generatedAt.slice(0, 10)) || !Number.isFinite(Date.parse(generatedAt)) ||
      Date.parse(generatedAt) > Date.now() || Date.parse(generatedAt) < Date.parse(productReportCutoffs(endDate).windowClosedAt)) {
    throw new Error('Invalid target report size or generation time.');
  }
  const seen = new Set<string>();
  const days = rows.map(row => {
    const campaignId = reportIdentifier(row.campaignId);
    const adGroupId = reportIdentifier(row.adGroupId);
    const targetId = reportIdentifier(row.keywordId); // Both clauses and keywords use keywordId in spTargeting.
    const date = row.date;
    if (!campaignId || !adGroupId || !targetId || !isReportDay(date) || date < startDate || date > endDate) {
      throw new Error('Invalid target identity or date.');
    }
    const identity = { campaignId, adGroupId, targetId };
    const key = targetKey(identity) + ':' + date;
    if (seen.has(key)) throw new Error('Duplicate target day.');
    seen.add(key);
    return {
      ...identity, date, kind: reportKind(row.keywordType),
      costCents: reportMoneyCents(row.cost), salesCents: reportMoneyCents(row.sales7d), clicks: reportCount(row.clicks),
    };
  });
  return { startDate, endDate, generatedAt, days };
}

type Entity = Record<string, unknown>;
export type TargetLists = Record<'campaigns' | 'adGroups' | 'keywords' | 'targetingClauses', Entity[]>;

function id(value: unknown) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) throw new Error('Invalid current target identity.');
  return value;
}

function label(value: unknown) {
  return typeof value === 'string' && value.trim() && value.length <= 300 ? value : 'Unknown';
}

// The transport rejects duplicate IDs within each list. Keyword and clause IDs
// can still collide across lists, so the review also checks the composite key.
export function currentTargets(lists: TargetLists): CurrentTarget[] {
  const campaigns = new Map(lists.campaigns.map(row => [id(row.campaignId), row]));
  const groups = new Map(lists.adGroups.map(row => [id(row.campaignId) + ':' + id(row.adGroupId), row]));
  function resolve(row: Entity, keyword: boolean): CurrentTarget {
    const campaignId = id(row.campaignId);
    const adGroupId = id(row.adGroupId);
    const targetId = id(keyword ? row.keywordId : row.targetId);
    const campaign = campaigns.get(campaignId);
    const group = groups.get(campaignId + ':' + adGroupId);
    const automatic = !keyword && campaign?.targetingType === 'AUTO' && row.expressionType === 'AUTO';
    const kind = automatic ? 'Automatic' : campaign?.targetingType !== 'MANUAL' ? 'Unknown'
      : keyword ? 'Keyword' : row.expressionType === 'MANUAL' ? 'Product' : 'Unknown';
    const price = resolveTargetBid({ campaignId, adGroupId, kind }, row.bid, group && {
      campaignId: id(group.campaignId), adGroupId: id(group.adGroupId), defaultBid: group.defaultBid,
    });
    const expression = Array.isArray(row.expression) ? row.expression.map(term =>
      [label(term?.type), term?.value == null ? '' : label(term.value)].join(' ').trim()).join(', ') : '';
    return {
      campaignId, adGroupId, targetId, kind, campaign: label(campaign?.name), group: label(group?.name),
      name: keyword ? label(row.keywordText) + ' (' + label(row.matchType) + ')' : label(expression),
      editable: [campaign, group, row].every(entity => entity?.state === 'ENABLED' || entity?.state === 'PAUSED'),
      ...price,
    };
  }
  return [...lists.keywords.map(row => resolve(row, true)), ...lists.targetingClauses.map(row => resolve(row, false))];
}
