'use server';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/guard';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { validateDraftTemplate } from '@/lib/ads/naming';

export async function savePreferences(_state: { error: string | null; saved: boolean }, form: FormData) {
  await requireUser();
  let campaign: string;
  let group: string;
  try {
    campaign = validateDraftTemplate(String(form.get('campaign_template') ?? ''));
    group = validateDraftTemplate(String(form.get('ad_group_template') ?? ''));
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Invalid template.', saved: false };
  }
  const db = await createClient();
  const result = await db.from('ads_draft_preferences').upsert({ marketplace_id: DEFAULT_MARKETPLACE.id, campaign_template: campaign, ad_group_template: group }, { onConflict: 'marketplace_id' });
  if (result.error) return { error: 'Could not save preferences. Try again.', saved: false };
  revalidatePath('/ads');
  return { error: null, saved: true };
}
