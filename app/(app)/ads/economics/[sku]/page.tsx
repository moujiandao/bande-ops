import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { breakEvenAcos, type SkuEconomics } from '@/lib/ads/economics';
import { EconomicsForm } from './economics-form';

export default async function EconomicsPage({ params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const db = await createClient();
  const result = await db.from('ads_sku_economics').select('price_cents, landed_cost_cents, amazon_fees_cents, other_cost_cents, version, updated_at').eq('marketplace_id', DEFAULT_MARKETPLACE.id).eq('sku', sku).maybeSingle();
  if (result.error) throw new Error('Could not load product economics.');
  const values: SkuEconomics = result.data ?? { price_cents: null, landed_cost_cents: null, amazon_fees_cents: null, other_cost_cents: null };
  const ratio = breakEvenAcos(values);
  return <div className="mx-auto flex max-w-2xl flex-col gap-5">
    <Link href="/ads" className="text-sm text-muted underline">Back to Ads</Link>
    <header><h1 className="text-2xl font-semibold">Product economics</h1><p className="text-sm text-muted">{sku}</p></header>
    <section className="rounded-panel border border-border bg-panel p-4"><h2 className="font-semibold">Saved break-even ACOS</h2><p className="mt-1 text-lg">{ratio === null ? 'Unknown' : `${(ratio * 100).toFixed(1)}%`}</p><p className="text-sm text-muted">Based on the saved per-unit assumptions below. This threshold will be used when product-level Ads review is connected.</p></section>
    <EconomicsForm sku={sku} initial={values} version={result.data?.version ?? 0} />
  </div>;
}
