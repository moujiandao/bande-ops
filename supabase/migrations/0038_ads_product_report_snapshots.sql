-- Raw Amazon responses stay outside this mirror. Only normalized product-day
-- observations and the verified report scope belong in a snapshot.
create table public.ads_product_report_snapshots (
  marketplace_id text not null,
  profile_id text not null check (length(trim(profile_id)) > 0),
  source text not null check (source in ('fake', 'sandbox', 'production')),
  status text not null check (status in ('complete', 'incomplete')),
  attribution_basis text not null check (length(trim(attribution_basis)) > 0),
  currency text not null check (currency = 'USD'),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  -- Publisher supplies the end of the final day in Amazon's reporting calendar.
  window_closed_at timestamptz not null check (window_closed_at >= ((end_date + 1)::timestamp at time zone 'UTC')),
  synced_at timestamptz not null check (status = 'incomplete' or synced_at >= window_closed_at),
  expires_at timestamptz not null check (expires_at > synced_at),
  mature_after timestamptz not null check (mature_after >= window_closed_at),
  observations jsonb not null check (jsonb_typeof(observations) = 'array'),
  check (status = 'incomplete' or jsonb_array_length(observations) > 0),
  primary key (marketplace_id, profile_id, source)
);
alter table public.ads_product_report_snapshots enable row level security;
revoke all on public.ads_product_report_snapshots from public, anon, authenticated;
grant select, insert, update on public.ads_product_report_snapshots to service_role;
