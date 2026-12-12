'use server';

import { requireUser } from '@/lib/auth/guard';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { readCoverageSnapshot } from '@/lib/ads/coverage-snapshot';
import { targetGroupsForSku } from '@/lib/ads/draft-target-evidence';
import { configuredMembershipAccount } from '@/lib/ads/membership-sync';
import { readSearchTermObservations, type SearchTermObservations } from '@/lib/ads/search-term-observations';
import { getDataSourceMode } from '@/lib/env/mode';
import { createAdminClient } from '@/lib/supabase/admin';

export async function readProductSearchTerms(sku: string): Promise<SearchTermObservations> {
  await requireUser();
  const account = configuredMembershipAccount();
  if (typeof sku !== 'string' || !sku.trim() || sku.length > 200 || !account ||
      getDataSourceMode().ads !== 'production') return { state: 'unavailable' };

  try {
    const admin = createAdminClient();
    const marketplace = DEFAULT_MARKETPLACE.id;
    const coverage = await admin.from('ads_membership_snapshots')
      .select('status,synced_at,expires_at,memberships')
      .eq('marketplace_id', marketplace).eq('profile_id', account.profileId).eq('source', account.source).maybeSingle();
    if (coverage.error) return { state: 'unavailable' };
    const groups = targetGroupsForSku(sku, readCoverageSnapshot(coverage.data, Date.now()));
    if (!groups || groups.length > 100) return { state: 'unavailable' };
    if (!groups.length) return { state: 'missing' };

    const observed = await admin.from('ads_search_term_observations')
      .select('ad_group_id,campaign_id,start_date,end_date,observed_at,captured_rows,total_rows,source,terms,performance_totals')
      .eq('marketplace_id', marketplace).eq('profile_id', account.profileId).eq('source', 'ads-console')
      .in('ad_group_id', groups.map(group => group.adGroupId))
      .order('end_date', { ascending: false }).order('observed_at', { ascending: false }).limit(50);
    if (observed.error || !observed.data) return { state: 'unavailable' };
    return readSearchTermObservations(observed.data, groups, Date.now());
  } catch {
    return { state: 'unavailable' };
  }
}
