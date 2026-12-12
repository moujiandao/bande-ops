import { describe, expect, it, vi } from 'vitest';
import { productReportCutoffs, syncAdsProductReport } from './product-report-sync';
import { DEFAULT_MARKETPLACE } from './types';

vi.mock('server-only', () => ({}));

const account = { profileId: '123', sellerAccountId: 'isolated-seller', source: 'production' } as const;
const expected = { reportId: 'configured-report', startDate: '2026-11-15', endDate: '2026-11-21' };
const marketplaceId = DEFAULT_MARKETPLACE.id;
const productDay = {
  sku: 'isolated-sku', adId: 'ad', date: '2026-11-16', marketplaceId, profileId: account.profileId,
  currency: 'USD', attributionBasis: '7-day click', costCents: 101, salesCents: 0,
  promotedSalesCents: 0, clicks: 4, purchases: 0,
};
const capture = {
  profileId: account.profileId, source: account.source, marketplaceId, profile: { timezone: 'America/Los_Angeles' },
  report: {
    metadata: { ...expected, status: 'COMPLETED', generatedAt: '2026-12-12T09:00:00Z' },
    mapping: { state: 'normalized', observations: [productDay] },
    compressedBase64: 'private-data',
  },
};
const now = () => new Date('2026-12-12T12:00:00Z');

describe('Ads product report refresh', () => {
  it('uses the Pacific date boundary before and after a DST transition', () => {
    expect(productReportCutoffs('2026-10-28')).toEqual({
      windowClosedAt: '2026-10-29T07:00:00.000Z', matureAfter: '2026-11-05T08:00:00.000Z',
    });
    expect(productReportCutoffs('2026-03-07')).toEqual({
      windowClosedAt: '2026-03-08T08:00:00.000Z', matureAfter: '2026-03-15T07:00:00.000Z',
    });
  });

  it('publishes only the normalized snapshot using report generation time', async () => {
    const readExistingProductReport = vi.fn().mockResolvedValue(capture);
    const publish = vi.fn().mockResolvedValue({ error: null });
    await syncAdsProductReport({ account, expected, client: { readExistingProductReport }, publish, now });
    expect(readExistingProductReport).toHaveBeenCalledExactlyOnceWith(account, expected);
    expect(publish).toHaveBeenCalledExactlyOnceWith({
      p_attempted_at: now().toISOString(),
      p_snapshot: {
        marketplace_id: marketplaceId, profile_id: account.profileId, source: 'production', status: 'complete',
        attribution_basis: '7-day click', currency: 'USD', start_date: expected.startDate, end_date: expected.endDate,
        window_closed_at: '2026-11-22T08:00:00.000Z', mature_after: '2026-11-29T08:00:00.000Z',
        synced_at: '2026-12-12T09:00:00.000Z', expires_at: '2026-12-13T09:00:00.000Z', observations: [productDay],
      },
    });
  });

  it.each([
    { ...capture, profile: { timezone: 'UTC' } },
    { ...capture, profileId: 'different' },
    { ...capture, report: { ...capture.report, metadata: { ...capture.report.metadata, generatedAt: '2026-11-21T09:00:00Z' } } },
    { ...capture, report: { ...capture.report, metadata: { ...capture.report.metadata, generatedAt: '2026-11-29T00:30:00' } } },
    { ...capture, report: { ...capture.report, mapping: { state: 'unusable' } } },
  ])('records an invalid capture as incomplete', async verified => {
    const readExistingProductReport = vi.fn().mockResolvedValue(verified);
    const publish = vi.fn().mockResolvedValue({ error: null });
    await syncAdsProductReport({ account, expected, client: { readExistingProductReport }, publish, now });
    expect(publish).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({
      p_snapshot: expect.objectContaining({ status: 'incomplete', observations: [] }),
    }));
  });
});
