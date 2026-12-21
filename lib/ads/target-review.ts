import { productReportCutoffs, REPORT_TIMEZONE } from './product-report-sync';

type Identity = { campaignId: string; adGroupId: string; targetId: string };
export type TargetKind = 'Automatic' | 'Keyword' | 'Product' | 'Unknown';
type Metrics = { clicks: number | null; costCents: number | null; salesCents: number | null };
type TargetDay = Identity & Metrics & { date: string; kind: TargetKind };
export type TargetHistory = { startDate: string; endDate: string; generatedAt: string; days: TargetDay[] };
export type CurrentTarget = Identity & {
  kind: TargetKind; campaign: string; group: string; name: string;
  editable: boolean; bid: number | null; inherited: boolean;
};
type ReviewSource = { targets: CurrentTarget[]; history: TargetHistory[]; observedAt: string };

export function targetKey(row: Identity) {
  return [row.campaignId, row.adGroupId, row.targetId].join(':');
}

function shift(date: string, days: number) {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

export function targetWindow(now: Date, months = 3) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: REPORT_TIMEZONE }).format(now);
  const end = shift(today, -3);
  const date = new Date(end);
  const month = date.getUTCMonth() - months;
  const last = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
  date.setUTCMonth(month, Math.min(last, date.getUTCDate()));
  return { start: date.toISOString().slice(0, 10), end };
}

function ranges(dates: Iterable<string>) {
  const result: string[] = [];
  let start = '';
  let last = '';
  for (const date of [...dates].sort()) {
    if (!last || shift(last, 1) !== date) {
      start = date;
      result.push(date);
    } else result[result.length - 1] = start + ' to ' + date;
    last = date;
  }
  return result.join(', ');
}

export function resolveTargetBid(
  target: Pick<CurrentTarget, 'campaignId' | 'adGroupId' | 'kind'>, explicit: unknown,
  group?: { campaignId: string; adGroupId: string; defaultBid: unknown },
) {
  const inherited = explicit == null && target.kind === 'Automatic' &&
    group?.campaignId === target.campaignId && group.adGroupId === target.adGroupId;
  const value = inherited ? group.defaultBid : explicit;
  const decimal = typeof value === 'number' && value > 0
    ? /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value)) : null;
  const cents = decimal ? Number(BigInt(decimal[1]) * BigInt(100) +
    BigInt((decimal[2] ?? '').padEnd(2, '0'))) : null;
  const bid = Number.isSafeInteger(cents) ? cents : null;
  return { bid, inherited: inherited && bid !== null };
}

export function proposeBid({ clicks, costCents, salesCents }: Metrics, bid: number | null) {
  if ([clicks, costCents, salesCents, bid].some(n => n === null || !Number.isSafeInteger(n) || n < 0) ||
      clicks === null || clicks <= 8 || !salesCents || costCents === null || !bid) return null;
  // Compare before rounding the displayed percentage. Round half cents up once.
  const cost = BigInt(costCents) * BigInt(10);
  const sales = BigInt(salesCents);
  const change = cost >= sales * BigInt(6) ? -35 : cost < sales * BigInt(3) ? 20 : null;
  if (change === null) return null;
  const next = Number((BigInt(bid) * BigInt(100 + change) + BigInt(50)) / BigInt(100));
  return Number.isSafeInteger(next) && next !== bid ? { next, change } : null;
}

function sum(days: TargetDay[], metric: keyof Metrics) {
  if (!days.length) return null;
  let total = 0;
  for (const day of days) {
    const value = day[metric];
    if (value === null || !Number.isSafeInteger(total + value)) return null;
    total += value;
  }
  return total;
}

export function targetReview({ targets, history, observedAt }: ReviewSource, now: Date, extended = false) {
  const standard = targetWindow(now);
  let earlier: string | undefined;
  for (const report of history) {
    for (const { date } of report.days) {
      if (date < standard.start && (!earlier || date < earlier)) earlier = date;
    }
  }
  const { end } = standard;
  const start = extended && earlier ? earlier : standard.start;
  const covered = new Set<string>();
  const byTarget = new Map<string, TargetDay[]>();
  const periods = [];
  for (const report of history) {
    const from = report.startDate < start ? start : report.startDate;
    const to = report.endDate > end ? end : report.endDate;
    if (from > to) continue;
    const provisional = Date.parse(report.generatedAt) < Date.parse(productReportCutoffs(to).matureAfter);
    periods.push({ from, to, generatedAt: report.generatedAt, provisional });
    for (const day of report.days) {
      if (day.date < from || day.date > to) continue;
      covered.add(day.date);
      const key = targetKey(day);
      const days = byTarget.get(key) ?? [];
      days.push(day);
      byTarget.set(key, days);
    }
  }
  const gaps = [];
  let next = start;
  const gap = (from: string, to: string) => from === to ? from : from + ' to ' + to;
  for (const day of [...covered].sort()) {
    if (next < day) gaps.push(gap(next, shift(day, -1)));
    next = shift(day, 1);
  }
  if (next <= end) gaps.push(gap(next, end));
  const current = new Map<string, CurrentTarget | null>();
  for (const target of targets) {
    const key = targetKey(target);
    current.set(key, current.has(key) ? null : target);
  }
  const keys = new Set([...byTarget.keys(), ...current.keys()]);
  const rows = [...keys].map(key => {
    const days = byTarget.get(key) ?? [];
    const target = current.get(key);
    const knownKind = target?.kind ?? days[0]?.kind;
    const ambiguous = target === null || days.some(day => day.kind !== knownKind);
    const bid = ambiguous ? null : target?.bid ?? null;
    const metrics = ambiguous ? { clicks: null, costCents: null, salesCents: null }
      : { clicks: sum(days, 'clicks'), costCents: sum(days, 'costCents'), salesCents: sum(days, 'salesCents') };
    const status = ambiguous ? 'Ambiguous target' : !target ? 'No current target'
      : !target.editable ? 'Unavailable or unverified' : bid === null || target.kind === 'Unknown' ? 'Unknown configuration' : null;
    const [campaignId, adGroupId, targetId] = key.split(':');
    return {
      key, campaignId, adGroupId, targetId, campaign: target?.campaign ?? 'Unknown', group: target?.group ?? 'Unknown',
      name: target?.name ?? 'Unknown', kind: ambiguous ? 'Unknown' : knownKind ?? 'Unknown',
      dates: ambiguous ? '' : ranges(days.map(day => day.date)), ...metrics,
      acos: metrics.costCents !== null && metrics.salesCents ? metrics.costCents / metrics.salesCents : null,
      bid, inherited: bid !== null && target?.inherited, status,
      proposal: status ? null : proposeBid(metrics, bid),
    };
  });
  return { start, end, earlier, covered: ranges(covered), gaps: gaps.join(', '), periods, observedAt, rows };
}

export type TargetReview = ReturnType<typeof targetReview>;
