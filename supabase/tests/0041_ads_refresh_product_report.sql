\set ON_ERROR_STOP on
begin;
set local role service_role;
do $$
declare
  ready jsonb := '{
    "marketplace_id":"TEST_US","profile_id":"test","status":"complete",
    "attribution_basis":"7-day click","currency":"USD","start_date":"2026-11-15","end_date":"2026-11-21",
    "window_closed_at":"2026-11-22T08:00:00Z","mature_after":"2026-11-29T08:00:00Z",
    "synced_at":"2026-12-12T08:00:00Z","expires_at":"2026-12-13T08:00:00Z","observations":[{"sku":"retained"}]
  }';
begin
  perform public.ads_record_product_report_refresh(ready, '2026-12-12T09:00:00Z');
  perform public.ads_record_product_report_refresh(
    ready || '{"status":"incomplete","observations":[]}', '2026-12-12T10:00:00Z');
  perform public.ads_record_product_report_refresh(
    ready || '{"observations":[{"sku":"old"}]}', '2026-12-12T09:30:00Z');
  perform public.ads_record_product_report_refresh(
    ready || '{"synced_at":"2026-12-11T08:00:00Z","expires_at":"2026-12-12T08:00:00Z",
    "observations":[{"sku":"older-generation"}]}', '2026-12-12T11:00:00Z');

  if not exists (select 1 from public.ads_product_report_snapshots
      where marketplace_id = 'TEST_US' and profile_id = 'test' and source = 'production'
        and status = 'incomplete' and last_attempt_at = '2026-12-12T10:00:00Z'
        and last_complete_at = '2026-12-12T08:00:00Z'
        and synced_at = '2026-12-12T08:00:00Z' and observations = '[{"sku":"retained"}]'::jsonb) then
    raise exception 'An old response or failed attempt replaced the retained report';
  end if;
  if has_function_privilege('authenticated',
    'public.ads_record_product_report_refresh(jsonb,timestamptz)', 'execute') or has_function_privilege('anon',
    'public.ads_record_product_report_refresh(jsonb,timestamptz)', 'execute') then
    raise exception 'Direct report refresh is accessible without the service role';
  end if;
end $$;
rollback;
