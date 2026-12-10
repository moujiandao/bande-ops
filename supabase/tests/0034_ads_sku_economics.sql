-- Run after migration 0034 on isolated Supabase-compatible PostgreSQL.
\set ON_ERROR_STOP on
begin;
do $$ begin
 if has_table_privilege('anon','public.ads_sku_economics','select') or has_table_privilege('authenticated','public.ads_sku_economics','delete') or not has_table_privilege('authenticated','public.ads_sku_economics','update') then raise exception 'Unexpected economics privileges'; end if;
end $$;
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
insert into public.ads_sku_economics (marketplace_id,sku,price_cents,landed_cost_cents,amazon_fees_cents,other_cost_cents) values ('TEST','SKU',2500,500,750,0);
update public.ads_sku_economics set other_cost_cents=250 where marketplace_id='TEST' and sku='SKU' and version=1;
do $$ begin
 if not exists (select 1 from public.ads_sku_economics where sku='SKU' and version=2 and updated_by=auth.uid() and other_cost_cents=250) then raise exception 'Economics update or actor failed'; end if;
 update public.ads_sku_economics set other_cost_cents=100 where marketplace_id='TEST' and sku='SKU' and version=1;
 if found then raise exception 'Stale economics update succeeded'; end if;
 begin update public.ads_sku_economics set price_cents=0 where marketplace_id='TEST' and sku='SKU'; raise exception 'Zero price accepted'; exception when check_violation then null; end;
end $$;
reset role;
set local role anon;
do $$ begin begin perform * from public.ads_sku_economics; raise exception 'Anonymous economics read allowed'; exception when insufficient_privilege then null; end; end $$;
rollback;
