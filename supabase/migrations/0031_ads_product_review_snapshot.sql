-- One statement sees one MVCC snapshot for the catalog and exclusion settings.
-- Aggregate to a scalar so PostgREST's row limit cannot truncate the result.
create function public.ads_product_review_snapshot(p_marketplace_id text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'sku', c.sku,
    'title', c.title,
    'excluded', coalesce(p.excluded, false),
    'reason', coalesce(p.reason, '')
  ) order by c.sku), '[]'::jsonb)
  from public.catalog_items c
  left join public.ads_sku_preferences p
    on p.marketplace_id = c.marketplace_id and p.sku = c.sku
  where c.marketplace_id = p_marketplace_id;
$$;
revoke all on function public.ads_product_review_snapshot(text) from public, anon;
grant execute on function public.ads_product_review_snapshot(text) to authenticated;
