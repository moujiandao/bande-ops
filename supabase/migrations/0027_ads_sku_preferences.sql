-- Operator decisions about intentional advertising exclusions.
create table public.ads_sku_preferences (
  marketplace_id text not null default 'ATVPDKIKX0DER',
  sku text not null check (length(trim(sku)) between 1 and 200),
  excluded boolean not null default false,
  reason text not null default '' check (length(reason) <= 1000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (marketplace_id, sku),
  check (not excluded or length(trim(reason)) > 0)
);
alter table public.ads_sku_preferences enable row level security;
revoke all on public.ads_sku_preferences from public, anon, authenticated;
grant select, insert, update on public.ads_sku_preferences to authenticated;
create policy ads_sku_preferences_read on public.ads_sku_preferences for select to authenticated using (true);
create policy ads_sku_preferences_insert on public.ads_sku_preferences for insert to authenticated with check (true);
create policy ads_sku_preferences_update on public.ads_sku_preferences for update to authenticated using (true) with check (true);
create function public.stamp_ads_sku_preferences() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger ads_sku_preferences_stamp before insert or update on public.ads_sku_preferences
  for each row execute function public.stamp_ads_sku_preferences();
