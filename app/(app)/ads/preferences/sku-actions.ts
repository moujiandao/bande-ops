'use server';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/guard';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';

export async function saveSkuPreference(_state: { error: string | null }, form: FormData): Promise<{ error: string | null }> {
  await requireUser();
  const sku = form.get('sku');
  const choice = form.get('choice');
  const reason = form.get('reason');
  if (typeof sku !== 'string' || !sku.trim() || sku.length > 200 || (choice !== 'exclude' && choice !== 'include') || typeof reason !== 'string' || reason.length > 1000 || (choice === 'exclude' && !reason.trim())) {
    return { error: 'Enter a reason before excluding this product.' };
  }
  const db = await createClient();
  const result = await db.from('ads_sku_preferences').upsert({ marketplace_id: DEFAULT_MARKETPLACE.id, sku, excluded: choice === 'exclude', reason: choice === 'exclude' ? reason.trim() : '' }, { onConflict: 'marketplace_id,sku' });
  if (result.error) return { error: 'Could not save product preference. Try again.' };
  revalidatePath('/ads');
  return { error: null };
}
