-- Shared, operator-authored campaign naming preferences.
create table public.ads_draft_preferences (
  marketplace_id text primary key default 'ATVPDKIKX0DER',
  campaign_template text not null check (length(trim(campaign_template)) between 1 and 255),
  ad_group_template text not null check (length(trim(ad_group_template)) between 1 and 255),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.ads_draft_preferences enable row level security;
revoke all on public.ads_draft_preferences from public, anon, authenticated;
grant select, insert, update on public.ads_draft_preferences to authenticated;
create policy ads_draft_preferences_read on public.ads_draft_preferences for select to authenticated using (true);
create policy ads_draft_preferences_insert on public.ads_draft_preferences for insert to authenticated with check (true);
create policy ads_draft_preferences_update on public.ads_draft_preferences for update to authenticated using (true) with check (true);
create function public.stamp_ads_draft_preferences() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger ads_draft_preferences_stamp before insert or update on public.ads_draft_preferences
  for each row execute function public.stamp_ads_draft_preferences();
