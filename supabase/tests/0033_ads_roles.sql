-- Run after migration 0033 against isolated Supabase. Every change rolls back.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
update public.profiles set role='owner' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into public.catalog_items (marketplace_id, sku, asin, title) values ('ROLE_TEST','SKU','ASIN','Product');
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
do $$ begin
  if (select role from public.profiles where id=auth.uid()) <> 'owner' then raise exception 'Owner profile missing'; end if;
end $$;
insert into public.ads_campaign_drafts (id,marketplace_id,sku,targeting,campaign_name,ad_group_name)
values ('33333333-3333-4333-8333-333333333333','ROLE_TEST','SKU','manual','Campaign','Group');
insert into public.ads_sku_preferences (marketplace_id,sku,excluded,reason) values ('ROLE_TEST','SKU',true,'Owner exclusion');
reset role;
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
set local role authenticated;
do $$ begin
  if (select role from public.profiles where id=auth.uid()) <> 'staff' then raise exception 'Staff profile missing'; end if;
  if not exists (select 1 from public.ads_campaign_drafts where id='33333333-3333-4333-8333-333333333333') then raise exception 'Staff cannot read draft'; end if;
  if not exists (select 1 from jsonb_array_elements(public.ads_product_review_snapshot('ROLE_TEST')) row where row->>'sku'='SKU' and (row->>'excluded')::boolean) then raise exception 'Staff cannot read exclusion'; end if;
end $$;
update public.ads_campaign_drafts set notes='Staff edit' where id='33333333-3333-4333-8333-333333333333' and version=1;
do $$ begin
  if not exists (select 1 from public.ads_campaign_drafts where id='33333333-3333-4333-8333-333333333333' and notes='Staff edit' and updated_by=auth.uid() and version=2) then raise exception 'Staff draft edit failed'; end if;
end $$;
reset role;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
do $$ begin
  if not exists (select 1 from public.ads_campaign_drafts where id='33333333-3333-4333-8333-333333333333' and notes='Staff edit') then raise exception 'Owner cannot see staff edit'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform * from public.ads_campaign_drafts; raise exception 'Anonymous read allowed'; exception when insufficient_privilege then null; end;
end $$;
rollback;
