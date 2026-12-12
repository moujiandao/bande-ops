-- Read economics in the same catalog snapshot so large catalogs keep every SKU.
create or replace function public.ads_product_review_snapshot(p_marketplace_id text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'sku', c.sku,
    'title', c.title,
    'excluded', coalesce(p.excluded, false),
    'reason', coalesce(p.reason, ''),
    'economics', case when e.sku is not null then jsonb_build_object(
      'price_cents', e.price_cents,
      'landed_cost_cents', e.landed_cost_cents,
      'amazon_fees_cents', e.amazon_fees_cents,
      'other_cost_cents', e.other_cost_cents
    ) end
  ) order by c.sku), '[]'::jsonb)
  from public.catalog_items c
  left join public.ads_sku_preferences p
    on p.marketplace_id = c.marketplace_id and p.sku = c.sku
  left join public.ads_sku_economics e
    on e.marketplace_id = c.marketplace_id and e.sku = c.sku
  where c.marketplace_id = p_marketplace_id;
$$;
