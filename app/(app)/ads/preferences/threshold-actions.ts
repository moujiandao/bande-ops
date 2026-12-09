'use server';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/guard';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { parseThresholds } from '@/lib/ads/thresholds';

export async function saveThresholds(_state: { error: string | null; saved: boolean }, form: FormData) {
  await requireUser();
  let values: ReturnType<typeof parseThresholds>;
  try { values = parseThresholds(form); }
  catch (error) { return { error: error instanceof Error ? error.message : 'Invalid thresholds.', saved: false }; }
  const db = await createClient();
  const result = await db.from('ads_review_thresholds').upsert({ marketplace_id: DEFAULT_MARKETPLACE.id, ...values }, { onConflict: 'marketplace_id' });
  if (result.error) return { error: 'Could not save thresholds. Try again.', saved: false };
  revalidatePath('/ads');
  return { error: null, saved: true };
}
