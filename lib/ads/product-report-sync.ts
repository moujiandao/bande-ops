import type { AdsApiClient, CaptureAccount } from './client';
import { assertExpectedProductReport, type ExpectedProductReport } from './product-report-capture';
import { readProductReport } from './product-report-snapshot';
import { DEFAULT_MARKETPLACE } from './types';

const DAY_MS = 86_400_000;
export const REPORT_TIMEZONE = 'America/Los_Angeles';
const PACIFIC_OFFSET = new Intl.DateTimeFormat('en-US', { timeZone: REPORT_TIMEZONE, timeZoneName: 'longOffset' });

export function configuredProductReport(): ExpectedProductReport | null {
  const report = {
    reportId: process.env.ADS_CAPTURE_REPORT_ID?.trim() ?? '',
    startDate: process.env.ADS_CAPTURE_REPORT_START?.trim() ?? '',
    endDate: process.env.ADS_CAPTURE_REPORT_END?.trim() ?? '',
  };
  try {
    assertExpectedProductReport(report);
    return report;
  } catch {
    return null;
  }
}

/** Convert the close and lookback cutoff in the verified US reporting calendar. */
export function productReportCutoffs(endDate: string) {
  const end = Date.parse(endDate);
  const midnight = (calendarDays: number) => {
    const date = end + calendarDays * DAY_MS;
    // In Los Angeles the local midnight still uses the previous evening's
    // offset. Derive it separately for each boundary across DST transitions.
    const offset = PACIFIC_OFFSET.formatToParts(date).find(part => part.type === 'timeZoneName')?.value;
    if (offset !== 'GMT-07:00' && offset !== 'GMT-08:00') throw new Error('Unexpected US Ads reporting offset.');
    return new Date(date + Number(offset.slice(4, 6)) * 3_600_000).toISOString();
  };
  return { windowClosedAt: midnight(1), matureAfter: midnight(8) };
}

export async function syncAdsProductReport({
  account, expected, client, publish, now = () => new Date(),
}: {
  account: CaptureAccount;
  expected: ExpectedProductReport;
  client: Pick<AdsApiClient, 'readExistingProductReport'>;
  publish: (input: { p_snapshot: unknown; p_attempted_at: string }) => PromiseLike<{ error: unknown }>;
  now?: () => Date;
}) {
  if (account.source !== 'production') throw new Error('Product reports require the production Ads source.');
  assertExpectedProductReport(expected);
  const attempted = now();
  const { windowClosedAt, matureAfter } = productReportCutoffs(expected.endDate);
  const marketplaceId = DEFAULT_MARKETPLACE.id;
  const scope = { marketplaceId, profileId: account.profileId };
  const row = {
    marketplace_id: marketplaceId, profile_id: account.profileId, source: account.source,
    attribution_basis: '7-day click', currency: 'USD',
    start_date: expected.startDate, end_date: expected.endDate,
    window_closed_at: windowClosedAt, mature_after: matureAfter,
  };
  let snapshot: unknown = {
    ...row, status: 'incomplete', synced_at: attempted.toISOString(),
    expires_at: new Date(attempted.getTime() + DAY_MS).toISOString(), observations: [],
  };

  try {
    const capture = await client.readExistingProductReport(account, expected);
    const { metadata, mapping } = capture.report;
    const generated = typeof metadata.generatedAt === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(metadata.generatedAt)
      ? Date.parse(metadata.generatedAt) : NaN;
    if (capture.profileId === account.profileId && capture.source === account.source &&
        capture.marketplaceId === marketplaceId && capture.profile.timezone === REPORT_TIMEZONE &&
        metadata.reportId === expected.reportId && metadata.startDate === expected.startDate &&
        metadata.endDate === expected.endDate && metadata.status === 'COMPLETED' &&
        Number.isFinite(generated) && mapping.state === 'normalized') {
      const completed = {
        ...row, status: 'complete', synced_at: new Date(generated).toISOString(),
        expires_at: new Date(generated + DAY_MS).toISOString(), observations: mapping.observations,
      };
      if ('scope' in readProductReport(completed, scope, now().getTime())) snapshot = completed;
    }
  } catch {
    // Keep provider responses private and record the incomplete refresh.
  }

  const { error } = await publish({ p_snapshot: snapshot, p_attempted_at: attempted.toISOString() });
  if (error) throw new Error('Could not record the Ads product report refresh.');
}
