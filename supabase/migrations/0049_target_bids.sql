-- Campaign actions retain self-attributed inserts. Only service_role can append target events.
alter policy ads_write_log_insert_self on public.ads_write_log with check (
  actor_email = auth.jwt()->>'email' and change->>'kind' in ('pause','lower-budget','raise-budget')
);

create table public.ads_bid_reviews (
  id uuid primary key default gen_random_uuid(), actor uuid not null, scope text not null,
  started timestamptz not null default clock_timestamp(), extended boolean not null, choices jsonb
);
create table public.ads_bid_claims (
  batch uuid not null, scope text not null, choice jsonb not null, result jsonb,
  target_id text generated always as (split_part(choice->>'key', ':', 3)) stored not null,
  claimed timestamptz not null default clock_timestamp(), released timestamptz,
  primary key (batch, target_id)
);
create unique index ads_bid_exclusive on public.ads_bid_claims(scope,target_id) where released is null;
create table public.ads_fake_bids (key text primary key, cents integer not null check (cents > 0));
alter table public.ads_bid_reviews enable row level security;
alter table public.ads_bid_claims enable row level security;
alter table public.ads_fake_bids enable row level security;
revoke all on public.ads_bid_reviews, public.ads_bid_claims, public.ads_fake_bids from public, anon, authenticated;
grant select, insert, update, delete on public.ads_bid_reviews, public.ads_bid_claims, public.ads_fake_bids to service_role;
grant insert on public.ads_write_log to service_role;

-- Consume one preview and claim the entire selection or roll everything back.
-- Settlement and its audit event also commit together. A lost response cannot replay a claim.
create function public.record_target_bids(p_batch uuid, p_scope text, p_actor uuid, p_email text,
  p_phase text, p_rows jsonb) returns boolean language plpgsql set search_path = public, pg_temp as $$
declare
  review ads_bid_reviews;
  item jsonb;
  original jsonb;
begin
  if jsonb_array_length(p_rows) not between 1 and 100 or p_rows is null then raise exception 'Invalid batch'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_scope, 41));
  if p_phase = 'intent' then
    delete from ads_bid_reviews where id = p_batch and scope = p_scope and actor = p_actor
      and started > clock_timestamp() - interval '10 minutes' returning * into strict review;
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if p_phase = 'intent' then
      if not exists (select from jsonb_array_elements(review.choices) where value = item)
        or exists (select from ads_bid_claims where scope = p_scope
          and target_id = split_part(item->>'key', ':', 3) and released >= review.started)
        then raise exception 'Review expired'; end if;
      insert into ads_bid_claims(batch,scope,choice) values(p_batch,p_scope,item);
    elsif p_phase in ('outcome','reconcile') then
      update ads_bid_claims set result = item,
        released = case when item->>'status' in ('success','failure','reconciled') then clock_timestamp() end
        where batch = p_batch and scope = p_scope and released is null and choice->>'key' = item->>'key'
          and ((p_phase = 'outcome' and result is null) or (p_phase = 'reconcile' and
            (claimed <= clock_timestamp() - interval '5 minutes')))
        returning choice into strict original;
    else raise exception 'Invalid phase';
    end if;
    insert into ads_write_log(campaign_id,actor_email,change)
      values(split_part(item->>'key', ':', 1),p_email,jsonb_build_object(
        'kind','target-bid','batch',p_batch,'scope',p_scope,'actor',p_actor,'phase',p_phase,'detail',item));
  end loop;
  delete from ads_bid_reviews where started < clock_timestamp() - interval '10 minutes';
  return true;
end $$;
revoke all on function public.record_target_bids(uuid,text,uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.record_target_bids(uuid,text,uuid,text,text,jsonb) to service_role;
