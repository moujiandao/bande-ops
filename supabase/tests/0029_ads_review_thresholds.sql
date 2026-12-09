-- Run against an isolated Supabase-compatible database after migration 0029.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if has_table_privilege('anon', 'public.ads_review_thresholds', 'select') or
     has_table_privilege('anon', 'public.ads_review_thresholds', 'insert') or
     has_table_privilege('authenticated', 'public.ads_review_thresholds', 'delete') or
     not has_table_privilege('authenticated', 'public.ads_review_thresholds', 'update') then
    raise exception 'Unexpected threshold privileges';
  end if;
end $$;
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
insert into public.ads_review_thresholds (marketplace_id,min_waste_spend,min_waste_clicks,min_out_of_budget_days)
values ('TEST',20.50,12,3);
do $$ begin
  if not exists (select 1 from public.ads_review_thresholds where marketplace_id='TEST' and min_waste_clicks=12 and updated_by='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then raise exception 'Threshold or actor missing'; end if;
  begin update public.ads_review_thresholds set min_out_of_budget_days=0 where marketplace_id='TEST'; raise exception 'Invalid threshold accepted'; exception when check_violation then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform * from public.ads_review_thresholds; raise exception 'Anonymous read allowed'; exception when insufficient_privilege then null; end;
end $$;
rollback;
