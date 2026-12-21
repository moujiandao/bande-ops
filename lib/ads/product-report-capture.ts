import 'server-only';
import { gunzipSync } from 'node:zlib';
import { mapAdvertisedProductRows, preserveReportNumber } from './advertised-product-rows';

export const REPORT_METADATA_MEDIA_TYPE = 'application/vnd.getasyncreportresponse.v3+json';
const MAX_COMPRESSED = 16 * 1024 * 1024;
const MAX_DECOMPRESSED = 64 * 1024 * 1024;
const REQUIRED_COLUMNS = ['adId', 'advertisedSku', 'campaignBudgetCurrencyCode', 'date', 'cost', 'clicks', 'purchases7d', 'sales7d'];
// The North America production host from Amazon's reporting API example.
const REPORT_BUCKET = 'offline-report-storage-us-east-1-prod.s3.amazonaws.com';

export interface ExpectedProductReport {
  reportId: string;
  startDate: string;
  endDate: string;
}

function calendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function assertExpectedProductReport(report: ExpectedProductReport): void {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(report.reportId) ||
      !calendarDate(report.startDate) || !calendarDate(report.endDate) || report.startDate > report.endDate) {
    throw new Error('An existing report ID and a valid expected date range are required.');
  }
}

function reportUrl(value: unknown): URL {
  if (typeof value !== 'string') throw new Error('Ads report download URL is missing.');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Invalid Ads report download URL.'); }
  if (url.protocol !== 'https:' || url.hostname !== REPORT_BUCKET || url.username || url.password || url.port || url.hash ||
      !url.searchParams.has('X-Amz-Signature')) {
    throw new Error('Ads report download URL does not match the approved storage endpoint.');
  }
  return url;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function requireDailyReport(value: unknown, expected: ExpectedProductReport, specification: {
  reportTypeId: 'spAdvertisedProduct' | 'spSearchTerm' | 'spTargeting';
  groupBy: 'advertiser' | 'searchTerm' | 'targeting';
  columns: readonly string[];
}) {
  const metadata = record(value);
  const configuration = record(metadata?.configuration);
  const columns = configuration?.columns;
  if (metadata?.reportId !== expected.reportId || metadata.startDate !== expected.startDate || metadata.endDate !== expected.endDate ||
      configuration?.adProduct !== 'SPONSORED_PRODUCTS' || configuration.reportTypeId !== specification.reportTypeId ||
      configuration.timeUnit !== 'DAILY' || configuration.format !== 'GZIP_JSON' ||
      !Array.isArray(configuration.groupBy) || configuration.groupBy.length !== 1 || configuration.groupBy[0] !== specification.groupBy ||
      !Array.isArray(columns) || !specification.columns.every(column => columns.includes(column))) {
    throw new Error('Ads report does not match the expected Sponsored Products type, columns and dates.');
  }
  if (metadata.status !== 'COMPLETED') throw new Error('The existing Ads report has not completed.');
  return { metadata, configuration };
}

/** A filtered report cannot establish complete product or campaign coverage. */
export function requireUnfilteredProductReport(value: unknown, expected: ExpectedProductReport) {
  const { metadata, configuration } = requireDailyReport(value, expected, {
    reportTypeId: 'spAdvertisedProduct', groupBy: 'advertiser', columns: REQUIRED_COLUMNS,
  });
  const filters = configuration.filters;
  if (filters != null && (!Array.isArray(filters) || filters.length !== 0)) {
    throw new Error('A filtered Ads report cannot establish complete product coverage.');
  }
  return metadata;
}

function downloadExistingReport(metadata: Record<string, unknown>, signal?: AbortSignal) {
  const expires = typeof metadata.urlExpiresAt === 'string' ? Date.parse(metadata.urlExpiresAt) : NaN;
  if (!Number.isFinite(expires) || expires <= Date.now()) throw new Error('Ads report link is expired.');
  return readReportFile(metadata.url, metadata.fileSize, signal);
}

/** Download a verified, existing report. Metadata is returned without the signed URL. */
export async function captureExistingProductReport(value: unknown, expected: ExpectedProductReport & { profileId: string; marketplaceId: string }) {
  const metadata = requireUnfilteredProductReport(value, expected);
  const { url: _url, urlExpiresAt: _expires, fileSize: _size, ...safeMetadata } = metadata;
  const { rows, ...file } = await downloadExistingReport(metadata);
  return { metadata: safeMetadata, ...file, mapping: mapAdvertisedProductRows(rows, expected) };
}

export function requireSearchTermReport(value: unknown, expected: ExpectedProductReport) {
  return requireDailyReport(value, expected, {
    reportTypeId: 'spSearchTerm', groupBy: 'searchTerm',
    columns: ['date', 'campaignId', 'adGroupId', 'searchTerm', 'clicks', 'cost', 'purchases7d', 'sales7d'],
  });
}

/** Capture raw bytes for comparison. Filters may narrow search-term coverage. */
export async function captureExistingSearchTermReport(value: unknown, expected: ExpectedProductReport) {
  const { metadata, configuration } = requireSearchTermReport(value, expected);
  const { compressedBase64, rowCount } = await downloadExistingReport(metadata);
  return {
    metadata: {
      ...expected, status: metadata.status, generatedAt: metadata.generatedAt,
      configuration: {
        adProduct: configuration.adProduct, reportTypeId: configuration.reportTypeId, timeUnit: configuration.timeUnit,
        format: configuration.format, groupBy: configuration.groupBy, columns: configuration.columns, filters: configuration.filters,
      },
    },
    compressedBase64, rowCount,
  };
}

export async function readReportFile(rawUrl: unknown, fileSize: unknown, signal?: AbortSignal) {
  if (typeof fileSize !== 'number' || !Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > MAX_COMPRESSED) {
    throw new Error('Ads report compressed file size is unsupported.');
  }
  const url = reportUrl(rawUrl);
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', redirect: 'error', cache: 'no-store', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000) });
  } catch {
    throw new Error('Could not download the existing Ads report.');
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new Error('Ads report storage returned no usable response.');
  }
  const chunks: Uint8Array[] = [];
  const reader = response.body.getReader();
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > fileSize) throw new Error('Ads report exceeded its declared size.');
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {});
    throw new Error('Ads report download was incomplete or exceeded its size.');
  } finally {
    reader.releaseLock();
  }
  if (size !== fileSize) throw new Error('Ads report size did not match its metadata.');
  const compressed = Buffer.concat(chunks);
  const rows = decodeProductReportFile(compressed);
  return { compressedBase64: compressed.toString('base64'), rowCount: rows.length, rows };
}

export function decodeProductReportFile(compressed: Buffer): Record<string, unknown>[] {
  if (!compressed.length || compressed.length > MAX_COMPRESSED) throw new Error('Unsupported Ads report size.');
  let rows: unknown;
  try {
    const decoded = gunzipSync(compressed, { maxOutputLength: MAX_DECOMPRESSED });
    rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decoded), preserveReportNumber);
  } catch {
    throw new Error('Ads report was not a supported compressed JSON file.');
  }
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('Ads report had no data rows.');
  return rows as Record<string, unknown>[];
}

export async function downloadTargetReport(value: unknown, expected: ExpectedProductReport, signal: AbortSignal) {
  const { metadata, configuration } = requireDailyReport(value, expected, {
    reportTypeId: 'spTargeting', groupBy: 'targeting',
    columns: ['date', 'campaignId', 'adGroupId', 'keywordId', 'keywordType', 'matchType', 'clicks', 'cost', 'sales7d'],
  });
  const filters = configuration.filters;
  if (filters != null && (!Array.isArray(filters) || filters.length)) throw new Error('Filtered target report.');
  const { rows } = await downloadExistingReport(metadata, signal);
  return { rows, generatedAt: metadata.generatedAt };
}
