-- One atomic membership snapshot per Ads profile, marketplace and source.
create table public.ads_membership_snapshots (
  marketplace_id text not null,
  profile_id text not null check (length(trim(profile_id)) > 0),
  source text not null check (source in ('fake', 'sandbox', 'production')),
  status text not null check (status in ('complete', 'incomplete')),
  synced_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > synced_at),
  memberships jsonb not null check (jsonb_typeof(memberships) = 'array'),
  check (status = 'incomplete' or jsonb_array_length(memberships) > 0),
  primary key (marketplace_id, profile_id, source)
);
alter table public.ads_membership_snapshots enable row level security;
revoke all on public.ads_membership_snapshots from public, anon, authenticated;
grant select, insert, update on public.ads_membership_snapshots to service_role;
