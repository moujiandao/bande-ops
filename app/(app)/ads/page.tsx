import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { loadSessionUser } from '@/lib/auth/session';
import type { AdsCampaignRow, AdsCampaignMetricsRow } from '@/lib/ads/types';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { breakEvenAcos, type SkuEconomics } from '@/lib/ads/economics';
import { readCoverageSnapshot, reviewCoverage, type CoverageSnapshot } from '@/lib/ads/coverage-snapshot';
import { getDataSourceMode } from '@/lib/env/mode';
import { readProductReport, type ProductReportSnapshot } from '@/lib/ads/product-report-snapshot';
import { productReview } from '@/lib/ads/product-review';
import { readBudgetReview } from '@/lib/ads/budget-review';
import { refreshAdsMembershipAction, refreshAdsProductReportAction, syncAdsAction } from './actions';
import { configuredMembershipAccount } from '@/lib/ads/membership-sync';
import { configuredProductReport } from '@/lib/ads/product-report-sync';
import { updateAcosTargetAction } from '@/lib/ads/rules-actions';
import { AdsTable, type AdsTableRow } from './ads-table';
import { SkuForm } from './preferences/sku-form';
import { SearchTermEvidence } from './search-term-evidence';
import { TargetEvidence } from './target-evidence';
import { groupProductMemberships, ProductMembershipDetails } from './product-membership-details';
import { AdsRefreshButton } from './ads-refresh-button';

/**
 * Ads (Module 2, slices A1 + A2 + A4) — Sponsored Products campaign list with
 * performance metrics, made actionable.
 *
 * Server component. Reads the `ads_campaigns` and `ads_campaign_metrics` synced
 * mirrors plus the `ads_rules` ACOS target (operational, user-authored) through
 * the authenticated Supabase server client (RLS), joins campaigns to metrics by
 * the natural key (marketplace_id, campaign_id), and hands the raw rows to a
 * client table that adds search, sort (by spend / ACOS), and per-campaign
 * wasted-spend flags. The mirrors are rebuildable from the Amazon Advertising
 * API (ADR-0001); "Sync now" repopulates them via the service-role write path.
 *
 * UNKNOWN rules: a null daily_budget, a null metric, an absent metrics row, or a
 * computed-UNKNOWN ACOS/ROAS all render a distinct muted "Unknown" badge, NEVER
 * as 0 or $0. ACOS/ROAS are COMPUTED (never stored); flags never trip on UNKNOWN
 * data. Decision-support only — nothing here writes back to Amazon.
 */

function formatTimestamp(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function mostRecentSyncedAt(rows: AdsCampaignRow[]): string | null {
  if (rows.length === 0) return null;
  return rows.reduce(
    (latest, row) => (row.synced_at > latest ? row.synced_at : latest),
    rows[0].synced_at,
  );
}

const metricKey = (marketplaceId: string, campaignId: string): string =>
  `${marketplaceId}:${campaignId}`;

type ProductSnapshot = { sku: string; title: string; excluded: boolean; reason: string; economics?: SkuEconomics | null };

const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const coverageLabels = { automatic: 'Automatic only', manual: 'Manual only', both: 'Auto and manual', neither: 'Neither', unknown: 'Unknown' };
const coverageMessages = {
  missing: 'Product coverage is unavailable until Ads membership is synced.',
  unavailable: 'Product coverage could not be loaded.',
  incomplete: 'The latest Ads membership sync is incomplete. Coverage gaps are unavailable.',
  stale: 'The Ads membership snapshot is stale. Coverage gaps are unavailable.',
};
const reportMessages = {
  missing: 'Product performance is unavailable until Ads reporting data is synced.',
  unavailable: 'Product reporting data could not be loaded.',
  incomplete: 'The product report is incomplete. Performance and recommendations are unavailable.',
};
const budgetMessages = {
  missing: 'Budget recommendations need verified out-of-budget days and current stock for all advertised SKUs.',
  unavailable: 'Campaign budget evidence could not be loaded.',
  incomplete: 'Campaign budget evidence is incomplete.',
  provisional: 'Attribution was still settling when the campaign report was pulled.',
  stale: 'Campaign budget evidence is stale.',
  unconfigured: 'Set the ACOS target below and configure out-of-budget days in Ads preferences. Budget review requires at least two days.',
};

type AdsRuleRow = {
  marketplace_id: string;
  acos_target: number;
  updated_at: string;
};

async function loadMembershipCoverage(): Promise<CoverageSnapshot> {
  const profileId = process.env.ADS_PROFILE_ID?.trim();
  if (!profileId) return { state: 'missing' };
  try {
    // Stored snapshots can include old profiles. Only the configured profile
    // and source may be served, so direct authenticated table access is denied.
    const result = await createAdminClient().from('ads_membership_snapshots')
      .select('status, synced_at, expires_at, memberships, last_complete_at')
      .eq('marketplace_id', DEFAULT_MARKETPLACE.id).eq('profile_id', profileId)
      .eq('source', getDataSourceMode().ads).maybeSingle();
    return result.error ? { state: 'unavailable' } : readCoverageSnapshot(result.data, Date.now());
  } catch {
    return { state: 'unavailable' };
  }
}

async function loadProductReport(): Promise<ProductReportSnapshot> {
  const profileId = process.env.ADS_PROFILE_ID?.trim();
  if (!profileId) return { state: 'missing' };
  const marketplaceId = DEFAULT_MARKETPLACE.id;
  try {
    const result = await createAdminClient().from('ads_product_report_snapshots')
      .select('marketplace_id, profile_id, status, attribution_basis, currency, start_date, end_date, window_closed_at, synced_at, expires_at, mature_after, observations, last_attempt_at, last_complete_at')
      .eq('marketplace_id', marketplaceId).eq('profile_id', profileId)
      .eq('source', getDataSourceMode().ads).maybeSingle();
    return result.error ? { state: 'unavailable' } : readProductReport(result.data, { marketplaceId, profileId }, Date.now());
  } catch {
    return { state: 'unavailable' };
  }
}

async function loadBudgetSnapshot(): Promise<{ data: unknown; readAt: number }> {
  const profileId = process.env.ADS_PROFILE_ID?.trim();
  if (!profileId) return { data: null, readAt: Date.now() };
  try {
    const result = await createAdminClient().rpc('ads_budget_review_snapshot', {
      p_marketplace_id: DEFAULT_MARKETPLACE.id,
      p_profile_id: profileId,
      p_source: getDataSourceMode().ads,
    });
    return { data: result.error ? undefined : result.data, readAt: Date.now() };
  } catch {
    return { data: undefined, readAt: Date.now() };
  }
}

function money(cents: number | null | undefined) {
  return cents == null ? 'Unknown' : usd.format(cents / 100);
}

type AdsTab = 'campaigns' | 'products' | 'budgets';

function resolveAdsTab(raw: string | string[] | undefined): AdsTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'products' || value === 'budgets') return value;
  return 'campaigns';
}

export default async function AdsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string | string[] }>;
}) {
  const resolvedParams = searchParams ? await searchParams : {};
  const activeTab = resolveAdsTab(resolvedParams.tab);
  const supabase = await createClient();

  // Role gates the write-back controls: only an owner may pause campaigns or
  // change budgets. Staff see recommendations but not the action buttons.
  const sessionUser = await loadSessionUser(supabase);
  const isOwner = sessionUser?.role === 'owner';
  const canRefreshCoverage = !!sessionUser && configuredMembershipAccount() !== null && getDataSourceMode().ads === 'production';
  const canRefreshReport = canRefreshCoverage && configuredProductReport() !== null;

  const [campaignsRes, metricsRes, ruleRes, productsRes, draftsRes, membership, report, thresholdsRes, budgetSnapshot] = await Promise.all([
    supabase
      .from('ads_campaigns')
      .select(
        'marketplace_id, campaign_id, name, state, daily_budget, targeting_type, start_date, end_date, synced_at',
      )
      .order('name', { ascending: true }),
    supabase
      .from('ads_campaign_metrics')
      .select(
        'marketplace_id, campaign_id, impressions, clicks, cost, sales, synced_at',
      ),
    supabase
      .from('ads_rules')
      .select('marketplace_id, acos_target, updated_at')
      .eq('marketplace_id', DEFAULT_MARKETPLACE.id)
      .maybeSingle(),
    supabase.rpc('ads_product_review_snapshot', { p_marketplace_id: DEFAULT_MARKETPLACE.id }),
    supabase.from('ads_campaign_drafts').select('id, sku, targeting, campaign_name, updated_at').eq('marketplace_id', DEFAULT_MARKETPLACE.id).order('updated_at', { ascending: false }),
    sessionUser ? loadMembershipCoverage() : Promise.resolve<CoverageSnapshot>({ state: 'unavailable' }),
    sessionUser ? loadProductReport() : Promise.resolve<ProductReportSnapshot>({ state: 'unavailable' }),
    supabase.from('ads_review_thresholds').select('min_waste_spend, min_waste_clicks, min_out_of_budget_days')
      .eq('marketplace_id', DEFAULT_MARKETPLACE.id).maybeSingle(),
    sessionUser ? loadBudgetSnapshot() : undefined,
  ]);

  const products = Array.isArray(productsRes.data) ? productsRes.data as ProductSnapshot[] : [];
  const productError = productsRes.error || !Array.isArray(productsRes.data);
  const { data, error } = campaignsRes;
  const rows = (data ?? []) as AdsCampaignRow[];

  // Join metrics by the natural key (marketplace_id, campaign_id). A missing
  // entry means UNKNOWN (no metrics synced for this campaign), NEVER 0.
  const metricsRows = (metricsRes.data ?? []) as AdsCampaignMetricsRow[];
  const metricsByKey = new Map<string, AdsCampaignMetricsRow>(
    metricsRows.map((m) => [metricKey(m.marketplace_id, m.campaign_id), m]),
  );

  // Don't let a metrics READ FAILURE masquerade as legitimately-absent metrics
  // (which render as UNKNOWN). Surface it instead of silently blanking to Unknown.
  const metricsError = metricsRes.error;
  if (metricsError) {
    console.error('ads: ads_campaign_metrics read failed', metricsError);
  }

  // ACOS target (operational, user-authored) is stored as a RATIO; the editor
  // below displays/edits it as a percent. null = not set yet (no 'high-acos').
  // A failed read looks identical to "not set" and would silently drop every
  // high-ACOS flag — surface it rather than swallow.
  if (ruleRes.error) {
    console.error('ads: ads_rules read failed', ruleRes.error);
  }
  const rule = (ruleRes.data ?? null) as AdsRuleRow | null;
  const acosTarget = rule?.acos_target ?? null;
  const acosTargetPercent = acosTarget !== null ? acosTarget * 100 : null;
  const productTarget = ruleRes.error ? 'Unavailable' : acosTarget === null ? 'Not set' :
    Number.isFinite(acosTarget) ? percent.format(acosTarget) : 'Unavailable';
  const thresholds = {
    minWasteSpend: thresholdsRes.error ? null : thresholdsRes.data?.min_waste_spend ?? null,
    minWasteClicks: thresholdsRes.error ? null : thresholdsRes.data?.min_waste_clicks ?? null,
    targetAcos: ruleRes.error ? null : acosTarget,
    minOutOfBudgetDays: thresholdsRes.error ? null : thresholdsRes.data?.min_out_of_budget_days ?? null,
  };
  const campaignMirror = error ? null : new Map(rows
    .filter(row => row.marketplace_id === DEFAULT_MARKETPLACE.id)
    .map(row => [row.campaign_id, row]));
  const budgetReview = readBudgetReview(budgetSnapshot?.data, budgetSnapshot?.readAt ?? 0, thresholds, campaignMirror);
  const membershipsBySku = groupProductMemberships(membership.state === 'current' ? membership.memberships : []);
  const productRows = products.map(product => {
    const { coverage, missing } = reviewCoverage(product.sku, product.excluded, membership);
    const review = 'scope' in report ? productReview({
      sku: product.sku,
      excluded: product.excluded,
      membership: membership.state === 'current' ? membership.memberships : [],
      membershipComplete: membership.state === 'current',
      membershipFresh: membership.state === 'current',
      performance: report.daysBySku.get(product.sku) ?? [],
      report: report.scope,
      reportFresh: report.state === 'current' || report.state === 'provisional',
      reportMature: report.mature,
      active: coverage !== 'unknown' && coverage !== 'neither' ? true : null,
      thresholds,
    }) : null;
    return { product, coverage, missing, review, waste: review?.signals.includes('waste-review') ?? false };
  });
  // Surface confirmed zero-purchase spend first and rank it by dollar impact.
  productRows.sort((a, b) => Number(b.waste) - Number(a.waste) ||
    (a.waste && b.waste ? (b.review?.performance.costCents ?? 0) - (a.review?.performance.costCents ?? 0) : 0));

  // Build raw rows for the client table; it computes ACOS/ROAS/flags itself.
  const tableRows: AdsTableRow[] = rows.map((row) => {
    const metrics = metricsByKey.get(metricKey(row.marketplace_id, row.campaign_id));
    return {
      marketplace_id: row.marketplace_id,
      campaign_id: row.campaign_id,
      name: row.name,
      state: row.state,
      daily_budget: row.daily_budget,
      targeting_type: row.targeting_type ?? null,
      start_date: row.start_date ?? null,
      end_date: row.end_date ?? null,
      impressions: metrics?.impressions ?? null,
      clicks: metrics?.clicks ?? null,
      cost: metrics?.cost ?? null,
      sales: metrics?.sales ?? null,
    };
  });

  const lastSynced = mostRecentSyncedAt(rows);
  const tabClass = (tab: AdsTab) =>
    `inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
      activeTab === tab
        ? 'border-accent text-foreground'
        : 'border-transparent text-muted hover:border-border-strong hover:text-foreground'
    }`;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Ads
          </h1>
          <p className="max-w-prose text-sm text-muted">
            Synced mirror of your Sponsored Products campaigns. Amazon is the
            source of truth.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {lastSynced ? (
            <span className="text-xs text-muted">
              Last synced{' '}
              <time dateTime={lastSynced} className="font-medium text-foreground">
                {formatTimestamp(lastSynced)}
              </time>
            </span>
          ) : (
            <span className="text-xs text-faint">Never synced</span>
          )}
          <form action={syncAdsAction}>
            <button
              type="submit"
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-panel-muted"
            >
              Sync now
            </button>
          </form>
        </div>
      </header>

      <nav
        aria-label="Ads views"
        className="flex flex-wrap items-center gap-2 border-b border-border"
      >
        <Link
          href="/ads"
          aria-current={activeTab === 'campaigns' ? 'page' : undefined}
          className={tabClass('campaigns')}
        >
          <span>Campaigns</span>
          <span className="rounded-full bg-panel-muted px-2 py-0.5 text-xs tabular-nums text-muted">
            {rows.length}
          </span>
        </Link>
        <Link
          href="/ads?tab=products"
          aria-current={activeTab === 'products' ? 'page' : undefined}
          className={tabClass('products')}
        >
          <span>Product review</span>
          <span className="rounded-full bg-panel-muted px-2 py-0.5 text-xs tabular-nums text-muted">
            {productRows.length}
          </span>
        </Link>
        <Link
          href="/ads?tab=budgets"
          aria-current={activeTab === 'budgets' ? 'page' : undefined}
          className={tabClass('budgets')}
        >
          <span>Budget review</span>
          {budgetReview.state === 'current' ? (
            <span className="rounded-full bg-panel-muted px-2 py-0.5 text-xs tabular-nums text-muted">
              {budgetReview.candidates.length}
            </span>
          ) : null}
        </Link>
        <Link href="/ads/targeting" className="border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted hover:text-foreground">
          Targeting
        </Link>
      </nav>

      {activeTab === 'products' ? (
      <section className="flex flex-col gap-3 rounded-panel border border-border bg-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Product Ads review</h2><div className="flex gap-4"><Link className="text-sm underline" href="/ads/preferences">Ads preferences</Link><Link className="text-sm underline" href="/ads/drafts/new">New draft</Link></div></div>
        {canRefreshCoverage && (
          <div className="flex flex-wrap gap-2">
            <form action={refreshAdsMembershipAction}>
              <AdsRefreshButton label="Refresh product coverage" pendingLabel="Refreshing product coverage…" />
            </form>
            {canRefreshReport && <form action={refreshAdsProductReportAction}>
              <AdsRefreshButton label="Refresh product report" pendingLabel="Refreshing product report…" />
            </form>}
          </div>
        )}
        <p className="text-sm text-muted">{membership.state === 'current'
          ? <>Enabled campaign coverage as of <time dateTime={membership.syncedAt}>{formatTimestamp(membership.syncedAt)}</time>.</>
          : coverageMessages[membership.state]}</p>
        {membership.state === 'incomplete' && membership.attemptAt && (
          <p className="text-sm text-muted">
            Last attempt <time dateTime={membership.attemptAt}>{formatTimestamp(membership.attemptAt)}</time>.
            {membership.lastCompleteAt && <> Last complete snapshot <time dateTime={membership.lastCompleteAt}>{formatTimestamp(membership.lastCompleteAt)}</time>.</>}
          </p>
        )}
        <p className="text-sm text-muted">{'scope' in report
          ? `Product report: ${report.scope.startDate} to ${report.scope.endDate} (${report.scope.attributionBasis}, USD). ${report.state === 'incomplete' ? 'Latest refresh incomplete. Showing the last complete report. Recommendations are unavailable.' : report.state === 'stale' ? (report.mature ? 'Stale. Recommendations are unavailable.' : 'Stale and provisional. Recommendations are unavailable.') : report.state === 'provisional' ? 'Provisional. Attribution was still settling when this report was generated.' : 'Mature zero-purchase spend is shown first.'}`
          : reportMessages[report.state]}</p>
        {'scope' in report && report.attemptAt && <p className="text-xs text-muted">
          Last report attempt <time dateTime={report.attemptAt}>{formatTimestamp(report.attemptAt)}</time>.
        </p>}
        {thresholdsRes.error && <p role="alert" className="text-sm text-muted">Waste review thresholds could not be loaded.</p>}
        <p className="text-sm text-muted">Account target ACOS: {productTarget}. Break-even ACOS uses the saved costs and selling price for each SKU.</p>
        {productError ? <p role="alert" className="text-sm">Could not load products.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="py-2">Product</th><th>Coverage</th><th>Performance</th><th>Eligibility</th><th>Economics</th><th>Draft</th></tr></thead><tbody>
          {productRows.map(({ product, coverage, missing, review, waste }) => {
            const breakEven = product.economics ? breakEvenAcos(product.economics) : null;
            const draftUrl = `/ads/drafts/new?sku=${encodeURIComponent(product.sku)}`;
            const performance = review?.performance;
            return (
              <tr key={product.sku} className="border-t border-border">
                <td className="py-3"><div>{product.title}</div><div className="text-xs text-muted">{product.sku}</div></td>
                <td>
                  {coverageLabels[coverage]}
                  <ProductMembershipDetails evidence={membershipsBySku.get(product.sku)}>
                    {canRefreshCoverage && membership.state === 'current' && coverage !== 'neither' && coverage !== 'unknown' &&
                      <div key={membership.syncedAt} className="space-y-2">
                        <TargetEvidence sku={product.sku} />
                        <SearchTermEvidence sku={product.sku} />
                      </div>}
                  </ProductMembershipDetails>
                </td>
                <td>{performance?.costCents == null ? 'Unknown' : <dl className="min-w-36 space-y-1 text-xs tabular-nums">
                  <div><dt className="inline">Spend </dt><dd className="inline">{money(performance.costCents)}</dd></div>
                  <div><dt className="inline">Attributed sales </dt><dd className="inline">{money(performance.salesCents)}</dd></div>
                  <div><dt className="inline">Same-SKU sales </dt><dd className="inline">{money(performance.promotedSalesCents)}</dd></div>
                  <div><dt className="inline">Clicks </dt><dd className="inline">{performance.clicks ?? 'Unknown'}</dd></div>
                  <div><dt className="inline">Purchases </dt><dd className="inline">{performance.purchases ?? 'Unknown'}</dd></div>
                  <div><dt className="inline">ACOS </dt><dd className="inline">{performance.acos === null ? 'Unknown' : percent.format(performance.acos)}</dd></div>
                  {waste && <div><dt className="inline font-medium">Review spend </dt><dd className="inline">Mature spend with zero purchases</dd></div>}
                  {review?.signals.includes('high-acos-review') && <div><dt className="inline font-medium">Review ACOS </dt><dd className="inline">Above account target</dd></div>}
                </dl>}</td>
                <td><SkuForm sku={product.sku} excluded={product.excluded} reason={product.reason} /></td>
                <td>
                  <div className="tabular-nums">Break-even ACOS: {breakEven === null ? 'Unknown' : percent.format(breakEven)}</div>
                  <Link className="text-xs underline" href={`/ads/economics/${encodeURIComponent(product.sku)}`}>Edit economics</Link>
                </td>
                <td>{missing.length ? <div className="flex flex-col gap-1">
                  {missing.map(targeting => (
                    <Link key={targeting} className="underline" href={`${draftUrl}&targeting=${targeting}`}>Draft {targeting}</Link>
                  ))}
                </div> : <Link className="underline" href={draftUrl}>Create draft</Link>}</td>
              </tr>
            );
          })}
        </tbody></table></div>}
        {draftsRes.error ? <p role="alert" className="text-sm">Could not load saved drafts. The draft database migration may be pending.</p> : <div><h3 className="font-medium">Saved drafts</h3>{(draftsRes.data ?? []).length === 0 ? <p className="text-sm text-muted">No saved drafts.</p> : <ul className="mt-2 space-y-2">{(draftsRes.data ?? []).map((draft: {id: string; sku: string; campaign_name: string}) => <li key={draft.id}><Link className="text-sm underline" href={`/ads/drafts/${draft.id}`}>{draft.campaign_name} ({draft.sku})</Link></li>)}</ul>}</div>}
      </section>
      ) : null}

      {activeTab === 'budgets' ? (
      <section className="flex flex-col gap-3 rounded-panel border border-border bg-panel p-4">
        <div>
          <h2 className="text-lg font-semibold">Campaign budget review</h2>
          <p className="text-sm text-muted">Review efficient campaigns that repeatedly ran out of budget and have fulfillable stock above their reorder points.</p>
        </div>
        {budgetReview.state !== 'current' ? <p className="text-sm text-muted">
          {budgetReview.state === 'unconfigured' && (ruleRes.error || thresholdsRes.error)
            ? 'Budget review targets could not be loaded.' : budgetMessages[budgetReview.state]}
        </p> : <>
          <p className="text-sm text-muted">
            {budgetReview.startDate} to {budgetReview.endDate} ({budgetReview.attributionBasis}, USD).
            Ranked by confirmed out-of-budget days, then by attributed sales.
          </p>
          {budgetReview.candidates.length === 0 ? <p className="text-sm text-muted">No campaigns qualified based on the available evidence.</p> :
            <ul className="divide-y divide-border">{budgetReview.candidates.map(campaign => (
              <li key={campaign.campaignId} className="py-3">
                <p className="break-words text-sm font-medium">{campaign.name}</p>
                <p className="text-sm text-muted">
                  {campaign.minimumDays ? `At least ${campaign.outOfBudgetDays} out-of-budget days from Amazon’s dated averages` :
                    `${campaign.outOfBudgetDays} out-of-budget days reported by Amazon`} · {percent.format(campaign.costCents / campaign.salesCents)} ACOS against {productTarget} target · {money(campaign.dailyBudgetCents)} daily budget
                </p>
                <p className="text-xs text-muted">Fulfillable stock was above the saved reorder point for {campaign.skuCount} advertised {campaign.skuCount === 1 ? 'SKU' : 'SKUs'} as of <time dateTime={campaign.stockCheckedAt}>{formatTimestamp(campaign.stockCheckedAt)}</time>.</p>
              </li>
            ))}</ul>}
          {budgetReview.insufficient > 0 && <p className="text-xs text-muted">Budget or stock evidence was insufficient for {budgetReview.insufficient} {budgetReview.insufficient === 1 ? 'campaign' : 'campaigns'}.</p>}
        </>}
      </section>
      ) : null}

      {activeTab === 'campaigns' ? (
        <>
          {metricsError ? (
            <div className="rounded-panel border border-border bg-panel-muted p-3 text-xs text-foreground">
              ⚠ Campaign metrics failed to load ({metricsError.message}). Spend / ACOS
              / ROAS below read &ldquo;Unknown&rdquo; because of this load error — not
              because Amazon reported them as unknown.
            </div>
          ) : null}

          {error ? (
            <div className="rounded-panel border border-border bg-panel p-5 text-sm text-muted">
              Couldn&apos;t load the campaigns mirror: {error.message}
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-panel border border-dashed border-border bg-panel p-8">
              <h2 className="text-sm font-medium text-foreground">No campaigns yet</h2>
              <p className="max-w-prose text-sm text-muted">
                The mirror is empty. Run a sync to pull your Sponsored Products
                campaigns from Amazon into this view.
              </p>
              <form action={syncAdsAction}>
                <button
                  type="submit"
                  className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:opacity-90"
                >
                  Sync now
                </button>
              </form>
            </div>
          ) : (
            <section className="flex flex-col gap-3" aria-labelledby="campaign-table-heading">
              <h2 id="campaign-table-heading" className="sr-only">Campaigns</h2>
              <AdsTable
                rows={tableRows}
                acosTarget={acosTarget}
                isOwner={isOwner}
                lastSynced={lastSynced}
              />
              <p role="status" className="rounded-panel border border-border bg-panel-muted p-3 text-xs text-muted">
                The existing campaign metrics do not include a reporting window or attribution maturity. Their freshness is unverified. Flags and suggestions are provisional, and do not use the product review thresholds. Check the dates and attribution in Amazon before acting.
              </p>
            </section>
          )}
        </>
      ) : null}

      {/* ACOS target editor (operational, user-authored). Drives 'high-acos'. */}
      {activeTab === 'campaigns' || activeTab === 'budgets' ? (
      <section className="flex flex-col gap-2 rounded-panel border border-border bg-panel p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">ACOS target</h2>
          {rule ? (
            <span className="text-[11px] text-faint">
              Updated {formatTimestamp(rule.updated_at)}
            </span>
          ) : (
            <span className="text-[11px] text-faint">Not set yet</span>
          )}
        </div>
        <p className="max-w-prose text-xs text-muted">
          Campaigns whose computed ACOS exceeds this target are flagged{' '}
          <span className="font-medium text-foreground">High ACOS</span>. Entered
          as a percentage.
        </p>
        <form action={updateAcosTargetAction} className="flex items-end gap-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted">Target ACOS (%)</span>
            <input
              type="number"
              name="acosTargetPercent"
              min={0}
              step="0.1"
              required
              defaultValue={acosTargetPercent ?? ''}
              placeholder="e.g. 25"
              className="w-32 rounded-md border border-border bg-panel px-3 py-1.5 text-sm text-foreground tabular-nums focus:border-accent focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:opacity-90"
          >
            Save target
          </button>
        </form>
      </section>
      ) : null}
    </div>
  );
}
