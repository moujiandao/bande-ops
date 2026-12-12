\set ON_ERROR_STOP on
begin;

set local role service_role;
insert into public.ads_search_term_observations
  (marketplace_id, profile_id, campaign_id, ad_group_id, start_date, end_date, observed_at, source, captured_rows, total_rows, terms)
values ('ISOLATED','PROFILE','123','456','2026-11-15','2026-11-21',now(),'ads-console',1,5,'[{"term":"local evidence"}]');
do $$ begin
  if not exists (select 1 from public.ads_search_term_observations where marketplace_id='ISOLATED' and ad_group_id='456')
  then raise exception 'Service role could not read the source evidence'; end if;
  begin
    update public.ads_search_term_observations set captured_rows=2 where marketplace_id='ISOLATED';
    raise exception 'Invalid source-row count accepted';
  exception when check_violation then null;
  end;
end $$;
reset role;

do $$ begin
  if has_table_privilege('anon', 'public.ads_search_term_observations', 'select') or
     has_table_privilege('authenticated', 'public.ads_search_term_observations', 'select') or
     has_table_privilege('authenticated', 'public.ads_search_term_observations', 'insert')
  then raise exception 'Search-term evidence bypasses the scoped action'; end if;
end $$;

rollback;
