import { describe, expect, it } from 'vitest';
import type { RecommendationRow } from './service';
import {
  REORDER_ANALYTICS_HISTORY_DAYS,
  lowFbaStockWithRecentSales,
  transferCandidates,
} from './workflow-data';

it('uses the same 365-day best-evidence horizon as Advanced Analytics', () => {
  expect(REORDER_ANALYTICS_HISTORY_DAYS).toBe(365);
});

it('excludes reconciled giveaways and reports missing adjustment evidence', () => {
  const base = row({ status: 'needs-review', reason: 'stale-fba-inventory' });
  const products = ['paid', 'giveaway', 'unreconciled'].map((sku) => ({ ...base, sku }));
  const ledger = products.map(({ sku }) => ({
    marketplace_id: base.marketplaceId, sku, activity_date: '2026-12-04',
    customer_shipments: 2, customer_shipments_valid: true,
    sellable_starting_balance: null, starting_balance_valid: null,
    sellable_ending_balance: null, ending_balance_valid: null,
  }));
  const adjustments = ['paid', 'giveaway'].map((sku) => ({
    marketplace_id: base.marketplaceId, sku, activity_date: '2026-12-04',
    ledger_units: 2, shipment_units: 2, excluded_units: sku === 'paid' ? 1 : 2,
    vine_units: 0, status: 'complete' as const, issue: null, classification_version: 1,
  }));
  const result = lowFbaStockWithRecentSales(products, ledger, new Date('2026-12-05T12:00:00Z'), adjustments);
  expect(result.rows.map((item) => item.sku)).toEqual(['paid']);
  expect(result.uncertainCount).toBe(1);
});

it('finds recent sales only for known FBA stock below 50 and reports unreadable sales', () => {
  const base = row({ status: 'needs-review', reason: 'stale-fba-inventory' });
  const products = [
    { ...base, sku: 'recent', sources: { ...base.sources, fba: 0 } },
    { ...base, sku: 'threshold', sources: { ...base.sources, fba: 50 } },
    { ...base, sku: 'old' },
    { ...base, sku: 'unknown', sources: { ...base.sources, fba: null } },
    { ...base, sku: 'unreadable' },
  ];
  const day = (sku: string, activity_date: string, valid: boolean | null = true) => ({
    marketplace_id: base.marketplaceId, sku, activity_date,
    customer_shipments: 1, customer_shipments_valid: valid,
    sellable_starting_balance: null, starting_balance_valid: null,
    sellable_ending_balance: null, ending_balance_valid: null,
  });
  const result = lowFbaStockWithRecentSales(products, [
    day('recent', '2026-09-05', null), day('threshold', '2026-12-04'),
    day('old', '2026-09-04'), day('unknown', '2026-12-04'),
    day('unreadable', '2026-12-04', false),
  ], new Date('2026-12-05T12:00:00Z'));
  expect(result.rows.map((item) => item.sku)).toEqual(['recent']);
  expect(result.uncertainCount).toBe(1);
});

function row(
  recommendation: RecommendationRow['recommendation'],
): RecommendationRow {
  return {
    marketplaceId: 'ATVPDKIKX0DER',
    sku: 'SKU',
    title: 'Product',
    imageUrl: null,
    usableSupply: 100,
    dailyDemand: 4,
    velocitySampleDays: 90,
    sourceMapping: { status: 'mapped', svdItemId: 'SKU', mappingSource: 'sku' },
    isLegacy: false,
    sources: { fba: 10, awd: 0, svd: 120, fbaInbound: 0, amazonSideCounted: 10 },
    fbaBreakdown: {
      fcTransfer: 0,
      available: 10,
      reserved: 0,
      inboundWorking: 0,
      inboundShipped: 0,
      inboundReceiving: 0,
      researching: 0,
      unfulfillable: 0,
    },
    svdBoxes: 2,
    svdUnitsPerBox: 60,
    boxName: 'Carton',
    fnSku: null,
    supplyBreakdown: null,
    recommendation,
  };
}

describe('transferCandidates', () => {
  it('keeps source-blocked rows out of transfer recommendations', () => {
    const blocked = row({ status: 'needs-review', reason: 'stale-fba-inventory' });
    const safe = row({
      status: 'ok',
      recommendedQty: 0,
      reasoning: {
        usableSupply: 100,
        dailyDemand: 4,
        leadTimeDays: 14,
        safetyStock: 0,
        coverageDays: 90,
        reorderPoint: 56,
        targetStock: 360,
        orderUpToLevel: 360,
      },
    });

    expect(transferCandidates([blocked], 30)).toEqual([]);
    expect(transferCandidates([safe], 30)).toEqual([safe]);
  });
});
