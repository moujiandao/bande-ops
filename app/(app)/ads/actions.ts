'use server';

import { revalidatePath } from 'next/cache';
import { AdsApiClient, getAdsClient } from '@/lib/ads';
import { createAdminClient } from '@/lib/supabase/admin';
import { syncCampaigns, syncCampaignMetrics } from '@/lib/ads/sync';
import { requireUser } from '@/lib/auth/guard';
import { getDataSourceMode } from '@/lib/env/mode';
import { configuredMembershipAccount, syncAdsMembership } from '@/lib/ads/membership-sync';
import { configuredProductReport, syncAdsProductReport } from '@/lib/ads/product-report-sync';

/**
 * Server action that triggers an Ads campaign sync from the /ads page.
 *
 * "Sync now" refreshes both the ads_campaigns mirror AND the
 * ads_campaign_metrics mirror. Wires the real dependencies — the configured
 * AdsClient (FakeAdsClient when AMAZON_USE_FAKE=true) and the service-role admin
 * client — into the injectable sync orchestrations, then revalidates the page so
 * the freshly mirrored rows render. Both deps are server-only and this file runs
 * only on the server ('use server').
 */
export async function syncAdsAction(): Promise<void> {
  // Server Actions are public endpoints — re-check auth independently of the
  // route-group layout gate.
  await requireUser();

  const client = getAdsClient();
  const admin = createAdminClient();

  // Campaigns first (the list), then metrics (joined to it by natural key).
  await syncCampaigns({ client, admin });
  await syncCampaignMetrics({ client, admin });

  revalidatePath('/ads');
}

export async function refreshAdsMembershipAction(): Promise<void> {
  await requireUser();
  const account = configuredMembershipAccount();
  if (!account || getDataSourceMode().ads !== 'production') return;
  const admin = createAdminClient();
  await syncAdsMembership({
    account,
    client: new AdsApiClient(),
    publish: snapshot => admin.rpc('ads_record_membership_refresh', snapshot),
  });
  revalidatePath('/ads');
}

export async function refreshAdsProductReportAction(): Promise<void> {
  await requireUser();
  const account = configuredMembershipAccount();
  const expected = configuredProductReport();
  if (!account || !expected || getDataSourceMode().ads !== 'production') return;
  const admin = createAdminClient();
  await syncAdsProductReport({
    account, expected,
    client: new AdsApiClient(),
    publish: input => admin.rpc('ads_record_product_report_refresh', input),
  });
  revalidatePath('/ads');
}
