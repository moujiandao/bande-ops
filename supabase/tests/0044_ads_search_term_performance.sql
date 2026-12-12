\set ON_ERROR_STOP on
begin;
set local role service_role;
insert into public.ads_search_term_observations
  (marketplace_id, profile_id, campaign_id, ad_group_id, start_date, end_date, observed_at, source, captured_rows, total_rows, terms)
values ('ISOLATED', 'PROFILE', '123', '456', '2026-11-15', '2026-11-21', now(), 'ads-console', 1, 2, '[{"term":"local evidence"}]');
do $$ begin
  begin
    update public.ads_search_term_observations set performance_totals='{"spendCents":0}' where marketplace_id='ISOLATED';
    raise exception 'Partial term capture accepted a performance claim';
  exception when check_violation then null;
  end;
end $$;
update public.ads_search_term_observations set total_rows=1,
  performance_totals='{"spendCents":0,"salesCents":0,"purchases":0}' where marketplace_id='ISOLATED';
reset role;
do $$ begin
  if has_table_privilege('anon','public.ads_search_term_observations','select') or
     has_table_privilege('authenticated','public.ads_search_term_observations','select') then
    raise exception 'New metrics bypass the scoped read action';
  end if;
end $$;
rollback;
