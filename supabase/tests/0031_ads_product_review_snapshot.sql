-- Run on an isolated Supabase-compatible database after migration 0031.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if has_function_privilege('anon', 'public.ads_product_review_snapshot(text)', 'execute') or
     not has_function_privilege('authenticated', 'public.ads_product_review_snapshot(text)', 'execute') then
    raise exception 'Unexpected snapshot function privileges';
  end if;
end $$;
insert into public.catalog_items (marketplace_id, sku, asin, title)
select 'SNAPSHOT_TEST', 'SKU-' || lpad(n::text, 4, '0'), 'ASIN', 'Product ' || n from generate_series(1,1201) n;
insert into public.catalog_items (marketplace_id,sku,asin,title) values ('OTHER_TEST','SKU-0001','ASIN','Other product');
insert into public.ads_sku_preferences (marketplace_id,sku,excluded,reason) values
('SNAPSHOT_TEST','SKU-1201',true,'Excluded'), ('OTHER_TEST','SKU-0001',true,'Other marketplace');
set local role authenticated;
do $$ declare result jsonb; begin
  result := public.ads_product_review_snapshot('SNAPSHOT_TEST');
  if jsonb_array_length(result) <> 1201 then raise exception 'Snapshot truncated'; end if;
  if not exists (select 1 from jsonb_array_elements(result) r where r->>'sku'='SKU-1201' and (r->>'excluded')::boolean and r->>'reason'='Excluded') then raise exception 'Exclusion missing'; end if;
  if not exists (select 1 from jsonb_array_elements(result) r where r->>'sku'='SKU-0001' and not (r->>'excluded')::boolean) then raise exception 'Cross-marketplace exclusion leaked'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.ads_product_review_snapshot('SNAPSHOT_TEST'); raise exception 'Anonymous execution allowed'; exception when insufficient_privilege then null; end;
end $$;
rollback;
