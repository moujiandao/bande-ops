-- Operator-entered assumptions in cents per sellable unit. NULL is unknown.
create table public.ads_sku_economics (
  marketplace_id text not null default 'ATVPDKIKX0DER',
  sku text not null check (length(trim(sku)) between 1 and 200),
  price_cents integer check (price_cents > 0 and price_cents <= 100000000),
  landed_cost_cents integer check (landed_cost_cents >= 0 and landed_cost_cents <= 100000000),
  amazon_fees_cents integer check (amazon_fees_cents >= 0 and amazon_fees_cents <= 100000000),
  other_cost_cents integer check (other_cost_cents >= 0 and other_cost_cents <= 100000000),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (marketplace_id, sku)
);
alter table public.ads_sku_economics enable row level security;
revoke all on public.ads_sku_economics from public, anon, authenticated;
grant select, insert, update on public.ads_sku_economics to authenticated;
create policy ads_sku_economics_read on public.ads_sku_economics for select to authenticated using (true);
create policy ads_sku_economics_insert on public.ads_sku_economics for insert to authenticated with check (true);
create policy ads_sku_economics_update on public.ads_sku_economics for update to authenticated using (true) with check (true);
create function public.stamp_ads_sku_economics() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now(); new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then new.version := old.version + 1; else new.version := 1; end if;
  return new;
end;
$$;
create trigger ads_sku_economics_stamp before insert or update on public.ads_sku_economics for each row execute function public.stamp_ads_sku_economics();
