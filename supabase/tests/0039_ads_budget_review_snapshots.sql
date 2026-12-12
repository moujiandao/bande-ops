\set ON_ERROR_STOP on
begin;
set local role service_role;
insert into public.ads_budget_review_snapshots (
  marketplace_id, profile_id, source, status, attribution_basis, currency,
  start_date, end_date, window_closed_at, synced_at, expires_at, mature_after, campaigns
) values (
  'TEST_MARKET', 'TEST_PROFILE', 'fake', 'incomplete', '7-day click', 'USD',
  '2026-11-24', '2026-11-30', '2026-12-01 08:00:00+00', now(),
  now() + interval '1 hour', '2026-12-08 08:00:00+00', '[]'
);
do $$ begin
  begin
    update public.ads_budget_review_snapshots set status = 'complete' where marketplace_id = 'TEST_MARKET';
    raise exception 'Empty complete budget report accepted';
  exception when check_violation then null;
  end;
end $$;
reset role;
do $$ begin
  if has_table_privilege('anon', 'public.ads_budget_review_snapshots', 'select')
    or has_table_privilege('authenticated', 'public.ads_budget_review_snapshots', 'select')
    or has_table_privilege('authenticated', 'public.ads_budget_review_snapshots', 'insert')
    or has_table_privilege('authenticated', 'public.ads_budget_review_snapshots', 'update')
  then raise exception 'Unexpected direct budget snapshot access'; end if;
end $$;
rollback;
