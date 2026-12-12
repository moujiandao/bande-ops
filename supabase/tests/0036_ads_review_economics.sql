\set ON_ERROR_STOP on
begin;
insert into public.catalog_items (marketplace_id, sku, asin, title) values
  ('REVIEW_TEST', 'COMPLETE', 'ASIN', 'Complete'),
  ('REVIEW_TEST', 'PARTIAL', 'ASIN', 'Partial'),
  ('REVIEW_TEST', 'MISSING', 'ASIN', 'Missing');
insert into public.ads_sku_economics
  (marketplace_id, sku, price_cents, landed_cost_cents, amazon_fees_cents, other_cost_cents) values
  ('REVIEW_TEST', 'COMPLETE', 2500, 500, 1000, 0),
  ('REVIEW_TEST', 'PARTIAL', 2500, 500, null, 0),
  ('OTHER_TEST', 'MISSING', 2500, 500, 1000, 0);
set local role authenticated;
do $$
declare
  result jsonb := public.ads_product_review_snapshot('REVIEW_TEST');
begin
  if (result -> 0 -> 'economics') is distinct from '{"price_cents":2500,"landed_cost_cents":500,"amazon_fees_cents":1000,"other_cost_cents":0}'::jsonb
    then raise exception 'Complete SKU costs missing'; end if;
  if (result -> 1 -> 'economics') is distinct from 'null'::jsonb
    then raise exception 'Another marketplace supplied the missing SKU costs'; end if;
  if (result -> 2 -> 'economics' -> 'amazon_fees_cents') is distinct from 'null'::jsonb
    then raise exception 'Missing fee must be retained as unknown'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.ads_product_review_snapshot('REVIEW_TEST'); raise exception 'Anonymous execution allowed'; exception when insufficient_privilege then null; end;
end $$;
rollback;
