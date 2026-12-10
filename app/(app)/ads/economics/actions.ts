'use server';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/guard';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { parseSkuEconomics } from '@/lib/ads/economics';

export type EconomicsState = { error: string | null; saved: boolean; version?: number };

export async function saveEconomics(_state: EconomicsState, form: FormData): Promise<EconomicsState> {
  await requireUser();
  const fail = (error: string): EconomicsState => ({ error, saved: false, version: _state.version });
  const sku = form.get('sku');
  if (typeof sku !== 'string' || !sku.trim() || sku.length > 200) return fail('Invalid SKU.');
  const rawVersion = form.get('version');
  if (typeof rawVersion !== 'string' || !/^\d+$/.test(rawVersion) || !Number.isSafeInteger(Number(rawVersion))) return fail('Invalid version.');
  const version = Number(rawVersion);
  let values: ReturnType<typeof parseSkuEconomics>;
  try { values = parseSkuEconomics(form); }
  catch (error) { return fail(error instanceof Error ? error.message : 'Invalid amounts.'); }
  const db = await createClient();
  const query = version === 0 ? db.from('ads_sku_economics').insert({ marketplace_id: DEFAULT_MARKETPLACE.id, sku, ...values }) : db.from('ads_sku_economics').update(values).eq('marketplace_id', DEFAULT_MARKETPLACE.id).eq('sku', sku).eq('version', version);
  const result = await query.select('version').maybeSingle();
  if ((version === 0 && result.error?.code === '23505') || (!result.error && !result.data)) {
    const existing = await db.from('ads_sku_economics').select('version, price_cents, landed_cost_cents, amazon_fees_cents, other_cost_cents').eq('marketplace_id', DEFAULT_MARKETPLACE.id).eq('sku', sku).maybeSingle();
    if (existing.error) return fail('Could not verify the previous save. Your edits are still in the form. Try again.');
    const row = existing.data;
    const same = row && row.version === version + 1 && row.price_cents === values.price_cents && row.landed_cost_cents === values.landed_cost_cents && row.amazon_fees_cents === values.amazon_fees_cents && row.other_cost_cents === values.other_cost_cents;
    if (!same) return fail('These economics changed. Copy your edits before reloading.');
  } else if (result.error) return fail('Could not save product economics. Try again.');
  revalidatePath('/ads');
  revalidatePath(`/ads/economics/${encodeURIComponent(sku)}`);
  return { error: null, saved: true, version: version + 1 };
}
