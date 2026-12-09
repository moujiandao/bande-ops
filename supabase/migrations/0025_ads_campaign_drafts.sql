-- Operator-authored campaign drafts. These rows do not write to Amazon.
create table public.ads_campaign_drafts (
  id uuid primary key,
  marketplace_id text not null default 'ATVPDKIKX0DER',
  sku text not null check (length(trim(sku)) between 1 and 200),
  targeting text not null check (targeting in ('automatic', 'manual')),
  campaign_name text not null check (length(trim(campaign_name)) between 1 and 255),
  ad_group_name text not null check (length(trim(ad_group_name)) between 1 and 255),
  daily_budget numeric check (daily_budget > 0),
  default_bid numeric check (default_bid > 0),
  notes text not null default '' check (length(notes) <= 5000),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.ads_campaign_drafts enable row level security;
revoke all on public.ads_campaign_drafts from public, anon, authenticated;
grant select, insert, update on public.ads_campaign_drafts to authenticated;
create policy ads_drafts_read on public.ads_campaign_drafts for select to authenticated using (true);
create policy ads_drafts_insert on public.ads_campaign_drafts for insert to authenticated with check (true);
create policy ads_drafts_update on public.ads_campaign_drafts for update to authenticated using (true) with check (true);

create function public.stamp_ads_campaign_draft() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
  else
    new.version := 1;
  end if;
  return new;
end;
$$;
create trigger ads_campaign_drafts_stamp before insert or update on public.ads_campaign_drafts
  for each row execute function public.stamp_ads_campaign_draft();
