-- Operator-chosen thresholds. NULL means the corresponding rule is not configured.
create table public.ads_review_thresholds (
  marketplace_id text primary key default 'ATVPDKIKX0DER',
  min_waste_spend numeric check (min_waste_spend >= 0 and min_waste_spend <= 1000000),
  min_waste_clicks integer check (min_waste_clicks >= 0 and min_waste_clicks <= 1000000),
  min_out_of_budget_days integer check (min_out_of_budget_days > 0 and min_out_of_budget_days <= 365),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.ads_review_thresholds enable row level security;
revoke all on public.ads_review_thresholds from public, anon, authenticated;
grant select, insert, update on public.ads_review_thresholds to authenticated;
create policy ads_review_thresholds_read on public.ads_review_thresholds for select to authenticated using (true);
create policy ads_review_thresholds_insert on public.ads_review_thresholds for insert to authenticated with check (true);
create policy ads_review_thresholds_update on public.ads_review_thresholds for update to authenticated using (true) with check (true);
create function public.stamp_ads_review_thresholds() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger ads_review_thresholds_stamp before insert or update on public.ads_review_thresholds
  for each row execute function public.stamp_ads_review_thresholds();
