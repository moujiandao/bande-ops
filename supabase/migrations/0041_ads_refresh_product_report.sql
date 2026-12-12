alter table public.ads_product_report_snapshots add column last_attempt_at timestamptz, add column last_complete_at timestamptz;
update public.ads_product_report_snapshots set last_attempt_at = synced_at,
  last_complete_at = case when status = 'complete' then synced_at end;
alter table public.ads_product_report_snapshots alter column last_attempt_at set default now();
alter table public.ads_product_report_snapshots alter column last_attempt_at set not null;

create function public.ads_record_product_report_refresh(p_snapshot jsonb, p_attempted_at timestamptz)
returns void
language sql
set search_path = public
as $$
  with input as (
    select * from jsonb_populate_record(null::public.ads_product_report_snapshots, p_snapshot)
  )
  insert into public.ads_product_report_snapshots as prior (
    marketplace_id, profile_id, source, status, attribution_basis, currency, start_date, end_date,
    window_closed_at, synced_at, expires_at, mature_after, observations, last_attempt_at, last_complete_at
  )
  select marketplace_id, profile_id, 'production', status, attribution_basis, currency, start_date, end_date,
    window_closed_at, synced_at, expires_at, mature_after, observations, p_attempted_at,
    case when status = 'complete' then synced_at end
  from input
  on conflict (marketplace_id, profile_id, source) do update
    set status = excluded.status,
        attribution_basis = case when excluded.status = 'complete' then excluded.attribution_basis else prior.attribution_basis end,
        currency = case when excluded.status = 'complete' then excluded.currency else prior.currency end,
        start_date = case when excluded.status = 'complete' then excluded.start_date else prior.start_date end,
        end_date = case when excluded.status = 'complete' then excluded.end_date else prior.end_date end,
        window_closed_at = case when excluded.status = 'complete' then excluded.window_closed_at else prior.window_closed_at end,
        synced_at = case when excluded.status = 'complete' then excluded.synced_at else prior.synced_at end,
        expires_at = case when excluded.status = 'complete' then excluded.expires_at else prior.expires_at end,
        mature_after = case when excluded.status = 'complete' then excluded.mature_after else prior.mature_after end,
        observations = case when excluded.status = 'complete' then excluded.observations else prior.observations end,
        last_attempt_at = excluded.last_attempt_at,
        last_complete_at = coalesce(excluded.last_complete_at, prior.last_complete_at)
    where prior.last_attempt_at < excluded.last_attempt_at
      and (excluded.status = 'incomplete' or prior.last_complete_at is null or excluded.synced_at >= prior.last_complete_at);
$$;

revoke all on function public.ads_record_product_report_refresh(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.ads_record_product_report_refresh(jsonb, timestamptz) to service_role;
