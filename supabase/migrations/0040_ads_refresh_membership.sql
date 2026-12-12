alter table public.ads_membership_snapshots add column last_complete_at timestamptz;
update public.ads_membership_snapshots set last_complete_at = synced_at where status = 'complete';

-- A late response from an older attempt must not replace newer evidence.
create function public.ads_record_membership_refresh(
  p_marketplace_id text, p_profile_id text, p_status text, p_synced_at timestamptz,
  p_expires_at timestamptz, p_memberships jsonb
)
returns void
language sql
set search_path = public
as $$
  insert into public.ads_membership_snapshots as current_snapshot (
    marketplace_id, profile_id, source, status, synced_at, expires_at, memberships, last_complete_at
  )
  values (p_marketplace_id, p_profile_id, 'production', p_status, p_synced_at, p_expires_at, p_memberships,
    case when p_status = 'complete' then p_synced_at end)
  on conflict (marketplace_id, profile_id, source) do update
    set status = excluded.status,
        synced_at = excluded.synced_at,
        expires_at = excluded.expires_at,
        memberships = case when excluded.status = 'complete' then excluded.memberships else current_snapshot.memberships end,
        last_complete_at = coalesce(excluded.last_complete_at, current_snapshot.last_complete_at)
    where current_snapshot.synced_at < excluded.synced_at;
$$;

revoke all on function public.ads_record_membership_refresh(text, text, text, timestamptz, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.ads_record_membership_refresh(text, text, text, timestamptz, timestamptz, jsonb)
  to service_role;
