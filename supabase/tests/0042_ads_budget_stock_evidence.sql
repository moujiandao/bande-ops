\set ON_ERROR_STOP on
begin;

do $$ begin
  if has_function_privilege('anon', 'public.ads_budget_review_snapshot(text,text,text)', 'execute')
    or has_function_privilege('authenticated', 'public.ads_budget_review_snapshot(text,text,text)', 'execute')
    or not has_function_privilege('service_role', 'public.ads_budget_review_snapshot(text,text,text)', 'execute')
  then raise exception 'Budget evidence RPC grants are incorrect'; end if;
end $$;

insert into public.source_sync_runs (id, source, marketplace_id, status, started_at, finished_at, data_source_mode) values
  ('00900000-0000-4000-8000-000000000001', 'fba_inventory', 'STOCK_MARKET', 'success', now() - interval '2 hours', now() - interval '1 hour', 'production'),
  ('00900000-0000-4000-8000-000000000002', 'fba_ledger', 'STOCK_MARKET', 'success', now() - interval '2 hours', now() - interval '1 hour', 'production');
insert into public.source_sync_state (marketplace_id, source, status, current_success_run_id, last_success_at)
select marketplace_id, source, status, id, finished_at from public.source_sync_runs where marketplace_id='STOCK_MARKET';
insert into public.source_sync_state (marketplace_id, source, status, current_success_run_id, last_success_at)
select marketplace_id, 'sales_velocity', status, id, finished_at from public.source_sync_runs where marketplace_id='STOCK_MARKET' and source='fba_ledger';
insert into public.inventory_levels (marketplace_id,sku,fn_sku,fulfillable_quantity,synced_at,sync_run_id) values
  ('STOCK_MARKET','ONE','FN1',30,now()-interval '90 minutes','00900000-0000-4000-8000-000000000001'),
  ('STOCK_MARKET','TWO','FN2',30,now()-interval '90 minutes','00900000-0000-4000-8000-000000000001');
insert into public.sales_velocity (marketplace_id,sku,fn_sku,daily_velocity,status,in_stock_sample_days,lookback_days_used,calculated_at,sync_run_id) values
  ('STOCK_MARKET','ONE','FN1',2,'ok',30,30,now()-interval '90 minutes','00900000-0000-4000-8000-000000000002'),
  ('STOCK_MARKET','TWO','FN2',2,'ok',30,30,now()-interval '90 minutes','00900000-0000-4000-8000-000000000002');
insert into public.replenishment_settings (marketplace_id,sku,lead_time_days,safety_stock) values
  ('STOCK_MARKET',null,10,4),
  ('STOCK_MARKET','TWO',null,10);

insert into public.ads_membership_snapshots (marketplace_id,profile_id,source,status,synced_at,expires_at,memberships)
values ('STOCK_MARKET','APPROVED','production','complete',now()-interval '2 hours',now()+interval '1 hour',
  '[{"campaignId":"C","sku":"ONE","adState":"enabled","adGroupState":"enabled","campaignState":"enabled"},
    {"campaignId":"C","sku":"TWO","adState":"enabled","adGroupState":"enabled","campaignState":"enabled"}]');
insert into public.ads_budget_review_snapshots (marketplace_id,profile_id,source,status,currency,attribution_basis,
  start_date,end_date,window_closed_at,mature_after,synced_at,expires_at,campaigns)
values ('STOCK_MARKET','APPROVED','production','complete','USD','7-day click',
  current_date-12,current_date-9,((current_date-8)::timestamp at time zone 'UTC'),
  ((current_date-1)::timestamp at time zone 'UTC'),now()-interval '2 hours',now()+interval '1 hour',
  '[{"campaignId":"C","membershipComplete":true,"advertisedSkus":["ONE","TWO"],"stockChecks":[
    {"sku":"ONE","supportsAdditionalDemand":true},{"sku":"TWO","supportsAdditionalDemand":true}]}]');

set local role service_role;
do $$
declare campaign jsonb;
begin
  if public.ads_budget_review_snapshot('STOCK_MARKET','WRONG','production') is not null
    or public.ads_budget_review_snapshot('STOCK_MARKET','APPROVED','sandbox') is not null
    or public.ads_budget_review_snapshot('OTHER_MARKET','APPROVED','production') is not null
  then raise exception 'Budget snapshot scope mismatch escaped'; end if;

  campaign := public.ads_budget_review_snapshot('STOCK_MARKET','APPROVED','production') #> '{campaigns,0}';
  if campaign->'membershipComplete' is distinct from 'true'::jsonb
    or not coalesce(campaign->'stockChecks' @> '[{"sku":"ONE","supportsAdditionalDemand":true},{"sku":"TWO","supportsAdditionalDemand":false}]', false)
  then raise exception 'Configured reorder headroom did not replace stored positive claims'; end if;
end $$;
reset role;

update public.inventory_levels set fulfillable_quantity=31 where marketplace_id='STOCK_MARKET' and sku='TWO';
set local role service_role;
do $$ begin
  if not coalesce(public.ads_budget_review_snapshot('STOCK_MARKET','APPROVED','production') #> '{campaigns,0,stockChecks}'
    @> '[{"sku":"ONE","supportsAdditionalDemand":true},{"sku":"TWO","supportsAdditionalDemand":true}]', false)
  then raise exception 'Both products with current stock headroom should qualify'; end if;
end $$;
reset role;

update public.source_sync_runs set data_source_mode='sandbox' where marketplace_id='STOCK_MARKET' and source='fba_inventory';
set local role service_role;
do $$ begin
  if not coalesce(public.ads_budget_review_snapshot('STOCK_MARKET','APPROVED','production') #> '{campaigns,0,stockChecks}'
    @> '[{"sku":"ONE","supportsAdditionalDemand":false},{"sku":"TWO","supportsAdditionalDemand":false}]', false)
  then raise exception 'Sandbox inventory qualified a production budget campaign'; end if;
end $$;
reset role;
update public.source_sync_runs set data_source_mode='production' where marketplace_id='STOCK_MARKET' and source='fba_inventory';

update public.inventory_levels set sync_run_id=null where marketplace_id='STOCK_MARKET' and sku='ONE';
set local role service_role;
do $$ begin
  if not coalesce(public.ads_budget_review_snapshot('STOCK_MARKET','APPROVED','production') #> '{campaigns,0,stockChecks}'
    @> '[{"sku":"ONE","supportsAdditionalDemand":false},{"sku":"TWO","supportsAdditionalDemand":true}]', false)
  then raise exception 'Inventory outside the current successful generation qualified'; end if;
end $$;
reset role;
update public.source_sync_state set status='failed' where marketplace_id='STOCK_MARKET' and source='fba_ledger';
update public.ads_membership_snapshots set memberships=memberships ||
  '[{"campaignId":"C","sku":"THREE","adState":"enabled","adGroupState":"enabled","campaignState":"enabled"}]'
where marketplace_id='STOCK_MARKET';

set local role service_role;
do $$
declare campaign jsonb;
begin
  campaign := public.ads_budget_review_snapshot('STOCK_MARKET','APPROVED','production') #> '{campaigns,0}';
  if campaign->'membershipComplete' is distinct from 'false'::jsonb
    or not coalesce(campaign->'stockChecks' @> '[{"sku":"ONE","supportsAdditionalDemand":false},{"sku":"TWO","supportsAdditionalDemand":false}]', false)
  then raise exception 'Incomplete membership, stale generation or failed demand sync qualified'; end if;
end $$;
rollback;
