\set ON_ERROR_STOP on
begin;
set local role service_role;
insert into public.ads_product_report_snapshots (
  marketplace_id, profile_id, source, status, attribution_basis, currency,
  start_date, end_date, window_closed_at, synced_at, expires_at, mature_after, observations
) values (
  'TEST_MARKET', 'TEST_PROFILE', 'fake', 'incomplete', '7-day click', 'USD',
  '2026-11-15', '2026-11-30', '2026-12-01 08:00:00+00', now(), now() + interval '1 hour', '2026-12-08', '[]'
);
do $$ begin
  begin
    update public.ads_product_report_snapshots set status = 'complete' where marketplace_id = 'TEST_MARKET';
    raise exception 'Empty complete report accepted';
  exception when check_violation then null;
  end;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin
    perform * from public.ads_product_report_snapshots;
    raise exception 'Authenticated report read allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.ads_product_report_snapshots set status = 'incomplete' where marketplace_id = 'TEST_MARKET';
    raise exception 'Authenticated report update allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform * from public.ads_product_report_snapshots;
    raise exception 'Anonymous report read allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
