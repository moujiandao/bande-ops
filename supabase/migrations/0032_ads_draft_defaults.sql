create table public.ads_draft_defaults (
  marketplace_id text primary key default 'ATVPDKIKX0DER',
  bidding_strategy text check (bidding_strategy in ('dynamic-down-only', 'dynamic-up-and-down', 'fixed')),
  daily_budget numeric check (daily_budget > 0 and daily_budget <= 1000000),
  default_bid numeric check (default_bid > 0 and default_bid <= 1000000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.ads_draft_defaults enable row level security;
revoke all on public.ads_draft_defaults from public, anon, authenticated;
grant select, insert, update on public.ads_draft_defaults to authenticated;
create policy ads_draft_defaults_read on public.ads_draft_defaults for select to authenticated using (true);
create policy ads_draft_defaults_insert on public.ads_draft_defaults for insert to authenticated with check (true);
create policy ads_draft_defaults_update on public.ads_draft_defaults for update to authenticated using (true) with check (true);
create function public.stamp_ads_draft_defaults() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger ads_draft_defaults_stamp before insert or update on public.ads_draft_defaults for each row execute function public.stamp_ads_draft_defaults();
