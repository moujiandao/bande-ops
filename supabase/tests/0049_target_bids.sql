-- Run against a disposable migrated database with psql.
\set ON_ERROR_STOP on
begin;
set local role authenticated;
set local request.jwt.claims = '{"email":"owner@example.test"}';
insert into public.ads_write_log(actor_email,campaign_id,change)
values ('owner@example.test','1','{"kind":"pause"}');
do $$
begin
  begin
    insert into public.ads_write_log(actor_email,campaign_id,change)
      values ('owner@example.test','1','{"kind":"target-bid"}');
    raise exception 'Forged intent accepted';
  exception when insufficient_privilege then null; end;
  assert not has_table_privilege('public.ads_bid_claims','INSERT');
  assert not has_function_privilege('public.record_target_bids(uuid,text,uuid,text,text,jsonb)','EXECUTE');
end $$;

set local role service_role;
do $$
declare
  actor_id uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  items jsonb := '[{"key":"1:10:100","before":95,"after":62},{"key":"2:11:101","before":95,"after":114}]';
begin
  insert into public.ads_bid_reviews(id,actor,scope,extended,choices)
    values(a,actor_id,'qa',false,items),(b,actor_id,'qa',false,items);
  perform public.record_target_bids(a,'qa',actor_id,'a','intent',items);
  begin
    perform public.record_target_bids(a,'qa',actor_id,'a','intent',items);
    raise exception 'Replay accepted';
  exception when no_data_found then null; end;
  perform public.record_target_bids(a,'qa',actor_id,'a','outcome',
    '[{"key":"1:10:100","status":"success"},{"key":"2:11:101","status":"unknown"}]');
  begin
    perform public.record_target_bids(b,'qa',actor_id,'a','intent',jsonb_build_array(items->1));
    raise exception 'Overlap accepted';
  exception when unique_violation then null; end;
  begin
    perform public.record_target_bids(a,'qa',actor_id,'a','reconcile','[{"key":"2:11:101","status":"reconciled"}]');
    raise exception 'Premature reconciliation accepted';
  exception when no_data_found then null; end;
  update public.ads_bid_claims set claimed = claimed - interval '5 minutes' where batch = a;
  perform public.record_target_bids(a,'qa',actor_id,'a','reconcile','[{"key":"2:11:101","status":"reconciled"}]');
  assert (select count(*) = 5 from public.ads_write_log where change->>'batch' = a::text);
  assert not exists(select from public.ads_bid_claims where batch = a and released is null);
  begin
    perform public.record_target_bids(b,'qa',actor_id,'a','intent',items);
    raise exception using errcode = '22000', message = 'Old preview accepted';
  exception when raise_exception then null; end;
end $$;
rollback;
