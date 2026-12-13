-- Run after migration 0046 against isolated Supabase. Every change rolls back.
\set ON_ERROR_STOP on
begin;
set local role service_role;
insert into public.ads_search_term_observations (
  marketplace_id, profile_id, campaign_id, ad_group_id, start_date, end_date, observed_at,
  source, captured_rows, total_rows, terms, performance_totals
) values (
  'ATVPDKIKX0DER','123','234','345','2026-11-15','2026-11-21','2026-12-13',
  'ads-api',1,1,'[{"term":"sample"}]','{"spendCents":0,"salesCents":0,"purchases":0}'
);
do $$
begin
  begin
    update public.ads_search_term_observations set performance_totals = null where ad_group_id = '345';
    raise exception 'API snapshot accepted without verified performance';
  exception when check_violation then null;
  end;
  begin
    update public.ads_search_term_observations
      set total_rows = 2, performance_totals = null where ad_group_id = '345';
    raise exception 'Partial API snapshot accepted';
  exception when check_violation then null;
  end;
end $$;
reset role;

set local role authenticated;
do $$
begin
  begin
    perform source from public.ads_search_term_observations where source='ads-api';
    raise exception 'Authenticated client can read API report evidence directly';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
