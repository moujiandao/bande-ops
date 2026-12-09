'use server';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/guard';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { parseDraftDefaults } from '@/lib/ads/draft-defaults';

export async function saveDraftDefaults(_state: { error: string | null; saved: boolean }, form: FormData) {
  await requireUser();
  let defaults: ReturnType<typeof parseDraftDefaults>;
  try { defaults = parseDraftDefaults(form); }
  catch (error) { return { error: error instanceof Error ? error.message : 'Invalid defaults.', saved: false }; }
  const db = await createClient();
  const result = await db.from('ads_draft_defaults').upsert({ marketplace_id: DEFAULT_MARKETPLACE.id, ...defaults }, { onConflict: 'marketplace_id' });
  if (result.error) return { error: 'Could not save draft defaults. Try again.', saved: false };
  revalidatePath('/ads');
  return { error: null, saved: true };
}
