import { archivedSkuKeys, isSkuArchived } from '@/lib/archive/skus';
import {
  analyticsSourceIssue,
  buildSalesAnalytics,
  inStockTrendSignalsBySku,
  momentumSignalsBySku,
  readAnalyticsHistory,
  type LedgerDbRow,
} from '@/lib/analytics/service';
import { createClient } from '@/lib/supabase/server';
import { readAnalyticsSettings, vineAdjustmentIssue } from '@/lib/analytics/settings';
import { readShipmentAdjustments, reconciledExcludedUnits, type AdjustmentRow } from '@/lib/shipments/read';
import { shouldReplenishFromSvd } from './replenish';
import { assembleRecommendations } from './service';

export const REORDER_ANALYTICS_HISTORY_DAYS = 365 as const;

export function lowFbaStockWithRecentSales(
  rows: Awaited<ReturnType<typeof assembleRecommendations>>['rows'],
  ledger: LedgerDbRow[],
  now: Date = new Date(),
  adjustments?: AdjustmentRow[],
) {
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
  const lastDay = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate();
  cutoff.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  const start = cutoff.toISOString().slice(0, 10);
  const end = now.toISOString().slice(0, 10);
  const adjustmentMap = new Map((adjustments ?? []).map((row) => [JSON.stringify([row.marketplace_id, row.sku, row.activity_date]), row]));
  const sold = new Set<string>();
  const uncertain = new Set<string>();
  for (const day of ledger) {
    if (day.activity_date < start || day.activity_date >= end) continue;
    const key = JSON.stringify([day.marketplace_id, day.sku]);
    if (day.customer_shipments_valid !== true && !(day.customer_shipments_valid === null && day.customer_shipments > 0)) { uncertain.add(key); continue; }
    if (day.customer_shipments <= 0) continue;
    const excluded = adjustments ? reconciledExcludedUnits(day, adjustmentMap.get(JSON.stringify([day.marketplace_id, day.sku, day.activity_date]))) : 0;
    if (excluded === null) uncertain.add(key);
    else if (day.customer_shipments > excluded) sold.add(key);
  }
  const low = rows.filter((row) => row.sources.fba !== null && row.sources.fba < 50);
  return {
    rows: low.filter((row) => sold.has(JSON.stringify([row.marketplaceId, row.sku])))
      .sort((a, b) => a.sources.fba! - b.sources.fba! || a.sku.localeCompare(b.sku)),
    uncertainCount: low.filter((row) => {
      const key = JSON.stringify([row.marketplaceId, row.sku]);
      return !sold.has(key) && uncertain.has(key);
    }).length,
  };
}

function reorderQty(
  row: Awaited<ReturnType<typeof assembleRecommendations>>['rows'][number],
): number {
  return row.recommendation.status === 'ok' ? row.recommendation.recommendedQty : 0;
}

/**
 * A transfer is safe only when the full recommendation has passed its source
 * checks. Transfer math can produce a number from partial mirrors, but a stale
 * or missing source must remain in review instead of becoming an action item.
 */
export function transferCandidates(
  rows: Awaited<ReturnType<typeof assembleRecommendations>>['rows'],
  svdToFbaTargetDays: number,
) {
  return rows.filter(
    (row) =>
      row.recommendation.status === 'ok' &&
      shouldReplenishFromSvd(row, svdToFbaTargetDays),
  );
}

/**
 * The shared server-side data boundary for the two inventory-planning routes.
 * Both workflows make different decisions from the same synced mirrors, so they
 * must apply the same archive, source-health, and analytics safety rules.
 */
export async function loadReorderWorkflowData() {
  const supabase = await createClient();
  const [recommendations, analyticsHistory, archivedRes, analyticsSettings] = await Promise.all([
    assembleRecommendations({ supabase }),
    readAnalyticsHistory({ supabase, historyDays: REORDER_ANALYTICS_HISTORY_DAYS }),
    supabase.from('archived_skus').select('marketplace_id, sku'),
    readAnalyticsSettings(supabase),
  ]);
  const { rows: sourceRows, errors, sourceHealth, policy } = recommendations;
  const archivedKeys = archivedSkuKeys(archivedRes.data ?? []);
  const rows = archivedRes.error
    ? []
    : sourceRows.filter(
        (row) => !isSkuArchived(archivedKeys, row.marketplaceId, row.sku),
      );
  const adjustment = analyticsSettings.excludeVine ? await readShipmentAdjustments({
    supabase, startDate: analyticsHistory.rows[0]?.activity_date ?? null,
    endDate: analyticsHistory.dataThroughDate,
  }) : undefined;
  const analyticsIssue = vineAdjustmentIssue(analyticsSettings, adjustment) ?? analyticsSourceIssue(sourceHealth);
  const analytics = analyticsHistory.error || analyticsIssue
    ? []
    : buildSalesAnalytics({
        products: rows,
        ledgerRows: analyticsHistory.rows,
        windowDays: 7,
        historyDays: REORDER_ANALYTICS_HISTORY_DAYS,
        dataThroughDate: analyticsHistory.dataThroughDate,
        excludeVine: analyticsSettings.excludeVine === true,
        adjustmentRows: adjustment?.rows,
        adjustmentThroughDate: adjustment?.throughDate,
      });
  const momentumBySku = analyticsHistory.error || analyticsIssue
    ? undefined
    : momentumSignalsBySku(analytics);
  const trendBySku = analyticsHistory.error || analyticsIssue
    ? undefined
    : inStockTrendSignalsBySku(analytics);
  const active = rows.filter((row) => !row.isLegacy);
  const inventoryState = sourceHealth.find((source) => source.source === 'fba_inventory');
  const inventoryTime = inventoryState?.lastSuccessAt ? Date.parse(inventoryState.lastSuccessAt) : NaN;
  const lowFbaError = analyticsHistory.error ?? analyticsSourceIssue(sourceHealth) ??
    vineAdjustmentIssue(analyticsSettings, adjustment) ??
    (errors.fbaInventory ? `FBA inventory: ${errors.fbaInventory}` : null) ??
    (errors.catalog ? `Catalog: ${errors.catalog}` : null) ??
    (errors.sourceState ? `Sync status: ${errors.sourceState}` : null) ??
    (!inventoryState || inventoryState.status !== 'success' || !Number.isFinite(inventoryTime) || Date.now() - inventoryTime > 48 * 60 * 60 * 1000
      ? 'FBA inventory sync is unavailable or more than 48 hours old' : null);
  const lowFbaResult = lowFbaError ? { rows: [], uncertainCount: 0 } : lowFbaStockWithRecentSales(rows, analyticsHistory.rows, new Date(), analyticsSettings.excludeVine ? adjustment?.rows : undefined);
  const legacy = rows.filter((row) => row.isLegacy);
  const svdToFbaTargetDays = policy.svdToFbaTargetDays;
  const replenishFromSvd = transferCandidates(active, svdToFbaTargetDays);
  const toReorder = active
    .filter((row) => row.recommendation.status === 'ok' && reorderQty(row) > 0)
    .sort((a, b) => reorderQty(b) - reorderQty(a));

  return {
    sourceRows,
    rows,
    sourceHealth,
    loadErrors: Object.entries(errors).filter(([, message]) => Boolean(message)),
    archiveError: archivedRes.error?.message ?? null,
    analyticsError: analyticsHistory.error ?? analyticsIssue ?? null,
    analyticsSettings,
    momentumBySku,
    trendBySku,
    policy,
    active,
    lowFbaStock: lowFbaResult.rows,
    lowFbaUncertainCount: lowFbaResult.uncertainCount,
    lowFbaError,
    legacy,
    replenishFromSvd,
    toReorder,
    needsReview: active.filter((row) => row.recommendation.status === 'needs-review'),
    wellStocked: active.filter(
      (row) => row.recommendation.status === 'ok' && reorderQty(row) === 0,
    ),
    trendingCount: toReorder.filter((row) => {
      const kind = momentumBySku?.[row.sku]?.kind;
      return kind === 'trending-up' || kind === 'sustained-growth';
    }).length,
    growingCount: toReorder.filter((row) => trendBySku?.[row.sku]?.kind === 'growing').length,
  };
}
