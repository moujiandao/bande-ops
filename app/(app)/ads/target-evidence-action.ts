'use server';

import { requireUser } from '@/lib/auth/guard';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { AdsApiClient } from '@/lib/ads/client';
import { createAdminClient } from '@/lib/supabase/admin';
import { getDataSourceMode } from '@/lib/env/mode';
import { configuredMembershipAccount } from '@/lib/ads/membership-sync';
import { readCoverageSnapshot } from '@/lib/ads/coverage-snapshot';
import { normalizeDraftTargetEvidence, targetGroupsForSku, type DraftTargetEvidence } from '@/lib/ads/draft-target-evidence';

export async function readTargetEvidence(sku: string): Promise<DraftTargetEvidence> {
  await requireUser();
  if (typeof sku !== 'string' || sku.trim() === '' || sku.length > 200) return { state: 'unavailable' };
  const account = configuredMembershipAccount();
  if (!account || getDataSourceMode().ads !== 'production') return { state: 'unavailable' };
  try {
    const { data, error } = await createAdminClient().from('ads_membership_snapshots')
      .select('status, synced_at, expires_at, memberships')
      .eq('marketplace_id', DEFAULT_MARKETPLACE.id).eq('profile_id', account.profileId)
      .eq('source', account.source).maybeSingle();
    if (error) return { state: 'unavailable' };
    const snapshot = readCoverageSnapshot(data, Date.now());
    if (snapshot.state !== 'current') return { state: 'unavailable' };
    const groups = targetGroupsForSku(sku, snapshot);
    if (!groups) return { state: 'unavailable' };
    if (!groups.length) return { state: 'no-enabled-ads' };
    const capture = await new AdsApiClient().readTargetEvidencePages(account, groups);
    return normalizeDraftTargetEvidence(capture, snapshot.syncedAt);
  } catch {
    return { state: 'unavailable' };
  }
}
