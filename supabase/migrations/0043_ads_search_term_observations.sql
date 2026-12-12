-- Dated discovery evidence, kept at the ad-group grain where it was observed.
create table public.ads_search_term_observations (
  marketplace_id text not null,
  profile_id text not null,
  campaign_id text not null check (campaign_id ~ '^[1-9][0-9]*$'),
  ad_group_id text not null check (ad_group_id ~ '^[1-9][0-9]*$'),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  observed_at timestamptz not null,
  source text not null check (source = 'ads-console'),
  captured_rows integer not null check (captured_rows > 0),
  total_rows integer not null check (total_rows >= captured_rows),
  terms jsonb not null check (jsonb_typeof(terms) = 'array' and jsonb_array_length(terms) = captured_rows),
  primary key (marketplace_id, profile_id, ad_group_id, start_date, end_date)
);
alter table public.ads_search_term_observations enable row level security;
revoke all on public.ads_search_term_observations from public, anon, authenticated;
grant select, insert, update on public.ads_search_term_observations to service_role;
