'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/guard';
import { createClient } from '@/lib/supabase/server';
import { parseDraft } from '@/lib/ads/drafts';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { AdsApiClient } from '@/lib/ads/client';
import { createAdminClient } from '@/lib/supabase/admin';
import { getDataSourceMode } from '@/lib/env/mode';
import { configuredMembershipAccount } from '@/lib/ads/membership-sync';
import { readCoverageSnapshot } from '@/lib/ads/coverage-snapshot';
import { normalizeDraftTargetEvidence, targetGroupsForSku, type DraftTargetEvidence } from '@/lib/ads/draft-target-evidence';

export type DraftSaveState = { error: string | null };

export type CampaignNameCheck = { campaign: boolean | null; draft: boolean | null } | null;

export async function readDraftTargetEvidence(sku: string): Promise<DraftTargetEvidence> {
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

/** Advisory exact-name lookup against the current workspace's saved records. */
export async function checkCampaignName(name: string, draftId: string): Promise<CampaignNameCheck> {
  await requireUser();
  const candidate = typeof name === 'string' ? name.trim() : '';
  if (!candidate || candidate.length > 255 || typeof draftId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(draftId)) return null;

  const db = await createClient();
  const marketplace = DEFAULT_MARKETPLACE.id;
  const [campaign, draft] = await Promise.all([
    db.from('ads_campaigns').select('campaign_id').eq('marketplace_id', marketplace).eq('name', candidate).limit(1).maybeSingle(),
    db.from('ads_campaign_drafts').select('id').eq('marketplace_id', marketplace).eq('campaign_name', candidate).neq('id', draftId).limit(1).maybeSingle(),
  ]);
  return {
    campaign: campaign.error ? null : Boolean(campaign.data),
    draft: draft.error ? null : Boolean(draft.data),
  };
}

export async function saveDraft(_previous: DraftSaveState, form: FormData): Promise<DraftSaveState> {
  await requireUser();
  const id = String(form.get('id') ?? '');
  let data: ReturnType<typeof parseDraft>;
  let version: number;
  try {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new Error('Invalid draft identifier.');
    const raw = String(form.get('version') ?? '');
    if (!/^\d+$/.test(raw)) throw new Error('Invalid draft version.');
    version = Number(raw);
    if (!Number.isSafeInteger(version) || version < 0) throw new Error('Invalid draft version.');
    data = parseDraft(form);
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Invalid draft.' };
  }
  const db = await createClient();
  const query = version === 0
    ? db.from('ads_campaign_drafts').insert({ ...data, id, marketplace_id: DEFAULT_MARKETPLACE.id })
    : db.from('ads_campaign_drafts').update(data).eq('id', id).eq('marketplace_id', DEFAULT_MARKETPLACE.id).eq('version', version);
  const result = await query.select('id').maybeSingle();
  if ((result.error && version === 0 && result.error.code === '23505') || (!result.error && !result.data && version > 0)) {
    const existing = await db.from('ads_campaign_drafts').select('sku, targeting, campaign_name, ad_group_name, daily_budget, default_bid, notes, evidence_start, evidence_end, bidding_strategy, target_notes, targets, campaign_template, ad_group_template, version')
      .eq('id', id).eq('marketplace_id', DEFAULT_MARKETPLACE.id).maybeSingle();
    if (existing.error) return { error: 'Could not verify the previous save. Your edits are still in the form. Try again.' };
    const row = existing.data;
    const same = row && row.version === version + 1 && row.sku === data.sku && row.targeting === data.targeting &&
      row.campaign_name === data.campaign_name && row.ad_group_name === data.ad_group_name &&
      Array.isArray(row.targets) && row.targets.length === data.targets.length &&
      data.targets.every((target, index) => row.targets[index]?.type === target.type && row.targets[index]?.value === target.value) &&
      row.bidding_strategy === data.bidding_strategy && row.target_notes === data.target_notes &&
      row.campaign_template === data.campaign_template && row.ad_group_template === data.ad_group_template &&
      (row.daily_budget === null ? null : Number(row.daily_budget)) === data.daily_budget &&
      (row.default_bid === null ? null : Number(row.default_bid)) === data.default_bid && row.notes === data.notes &&
      row.evidence_start === data.evidence_start && row.evidence_end === data.evidence_end;
    if (!same) return { error: 'This draft changed or was removed. Copy your edits before reloading.' };
  } else if (result.error) {
    return { error: 'Could not save this draft. Your edits are still in the form. Try again.' };
  } else if (!result.data) {
    return { error: 'This draft changed or was removed. Copy your edits before reloading.' };
  }
  revalidatePath('/ads');
  redirect(`/ads/drafts/${id}`);
}
