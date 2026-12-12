\set ON_ERROR_STOP on
begin;
set local role service_role;
select public.ads_record_membership_refresh('TEST_MARKET', 'TEST_PROFILE', 'complete',
  '2026-12-12 12:00:00Z', '2026-12-13 12:00:00Z', '[{"sku":"retained"}]');
select public.ads_record_membership_refresh('TEST_MARKET', 'TEST_PROFILE', 'incomplete',
  '2026-12-12 13:00:00Z', '2026-12-13 13:00:00Z', '[]');
select public.ads_record_membership_refresh('TEST_MARKET', 'TEST_PROFILE', 'complete',
  '2026-12-12 12:30:00Z', '2026-12-13 12:30:00Z', '[{"sku":"old"}]');
do $$ begin
  if not exists (
    select 1 from public.ads_membership_snapshots
    where marketplace_id = 'TEST_MARKET' and profile_id = 'TEST_PROFILE' and source = 'production'
      and status = 'incomplete' and synced_at = '2026-12-12 13:00:00Z'
      and last_complete_at = '2026-12-12 12:00:00Z'
      and memberships = '[{"sku":"retained"}]'::jsonb
  ) then raise exception 'Older attempt replaced the incomplete state or last good records were lost'; end if;

  if has_function_privilege('authenticated',
    'public.ads_record_membership_refresh(text,text,text,timestamptz,timestamptz,jsonb)', 'execute') then
    raise exception 'Authenticated direct refresh write allowed';
  end if;
  if has_function_privilege('anon',
    'public.ads_record_membership_refresh(text,text,text,timestamptz,timestamptz,jsonb)', 'execute') then
    raise exception 'Anonymous direct refresh write allowed';
  end if;
end $$;
rollback;
