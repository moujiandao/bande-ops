alter table public.source_sync_runs add column data_source_mode text
  check (data_source_mode in ('fake', 'sandbox', 'production'));

-- Read the Ads budget snapshot and the current FBA mirrors in one MVCC snapshot.
-- Stored stock claims must not outlive a failed or superseded FBA sync.
create function public.ads_budget_review_snapshot(
  p_marketplace_id text,
  p_profile_id text,
  p_source text
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select to_jsonb(snapshot) || jsonb_build_object('campaigns', coalesce((
    select jsonb_agg(
      case when jsonb_typeof(campaign.value) = 'object' then
        campaign.value || jsonb_build_object(
          'membershipComplete', coalesce(
            campaign.value->'membershipComplete' = 'true'::jsonb
            and not live_membership.unresolved
            and live_membership.skus @> (campaign.value->'advertisedSkus')
            and (campaign.value->'advertisedSkus') @> live_membership.skus, false),
          'stockCheckedAt', case when inventory_state.last_success_at is not null and velocity_state.last_success_at is not null
            then least(inventory_state.last_success_at, velocity_state.last_success_at) end,
          'stockExpiresAt', case when inventory_state.last_success_at is not null and velocity_state.last_success_at is not null
            then least(inventory_state.last_success_at, velocity_state.last_success_at) + interval '24 hours' end,
          'stockChecks', coalesce((
            select jsonb_agg(jsonb_build_object(
              'sku', advertised.sku,
              'supportsAdditionalDemand', coalesce(
                inventory_run.id is not null and ledger_run.id is not null and
                inventory.synced_at <= inventory_state.last_success_at and
                velocity.calculated_at <= velocity_state.last_success_at and
                inventory.synced_at > now() - interval '24 hours' and
                velocity.calculated_at > now() - interval '24 hours' and
                nullif(btrim(inventory.fn_sku), '') is not null and inventory.fn_sku = velocity.fn_sku and
                velocity.in_stock_sample_days > 0 and velocity.daily_velocity > 0 and
                inventory.fulfillable_quantity > (
                  velocity.daily_velocity * coalesce(settings.lead_time_days, global_settings.lead_time_days)
                  + coalesce(settings.safety_stock, global_settings.safety_stock)
                ), false)
            ))
            from jsonb_array_elements_text(case
              when jsonb_typeof(campaign.value->'advertisedSkus') = 'array' then campaign.value->'advertisedSkus'
              else '[]'::jsonb end) advertised(sku)
            left join public.inventory_levels inventory
              on inventory.marketplace_id = snapshot.marketplace_id and inventory.sku = advertised.sku
              and inventory.sync_run_id = inventory_state.current_success_run_id
            left join public.sales_velocity velocity
              on velocity.marketplace_id = snapshot.marketplace_id and velocity.sku = advertised.sku
              and velocity.sync_run_id = velocity_state.current_success_run_id and velocity.status = 'ok'
            left join public.replenishment_settings settings
              on settings.marketplace_id = snapshot.marketplace_id and settings.sku = advertised.sku
          ), '[]'::jsonb)
        )
      else campaign.value end
      order by campaign.ordinality
    )
    from jsonb_array_elements(snapshot.campaigns) with ordinality campaign(value, ordinality)
    cross join lateral (
      select jsonb_agg(distinct ad.value->'sku') filter (
        where ad.value->>'campaignId' = campaign.value->>'campaignId'
          and ad.value->>'adState' = 'enabled' and ad.value->>'adGroupState' = 'enabled'
          and ad.value->>'campaignState' = 'enabled'
          and nullif(btrim(ad.value->>'sku'), '') is not null
      ) as skus,
      bool_or(
        (ad.value->>'campaignId' is null or ad.value->>'campaignId' = campaign.value->>'campaignId')
        and coalesce(ad.value->>'adState', '') not in ('paused', 'archived')
        and coalesce(ad.value->>'adGroupState', '') not in ('paused', 'archived')
        and coalesce(ad.value->>'campaignState', '') not in ('paused', 'archived')
        and (ad.value->>'campaignId' is null or nullif(btrim(ad.value->>'sku'), '') is null
          or ad.value->>'adState' is distinct from 'enabled'
          or ad.value->>'adGroupState' is distinct from 'enabled'
          or ad.value->>'campaignState' is distinct from 'enabled')
      ) as unresolved
      from jsonb_array_elements(membership.memberships) ad(value)
    ) live_membership
  ), '[]'::jsonb))
  from public.ads_budget_review_snapshots snapshot
  left join public.ads_membership_snapshots membership
    on membership.marketplace_id = snapshot.marketplace_id and membership.profile_id = snapshot.profile_id
    and membership.source = snapshot.source and membership.status = 'complete'
    and membership.synced_at <= now() and membership.expires_at > now()
  left join public.source_sync_state inventory_state
    on inventory_state.marketplace_id = snapshot.marketplace_id and inventory_state.source = 'fba_inventory'
    and inventory_state.status = 'success' and inventory_state.last_success_at <= now()
  left join public.source_sync_state velocity_state
    on velocity_state.marketplace_id = snapshot.marketplace_id and velocity_state.source = 'sales_velocity'
    and velocity_state.status = 'success' and velocity_state.last_success_at <= now()
  left join public.source_sync_state ledger_state
    on ledger_state.marketplace_id = snapshot.marketplace_id and ledger_state.source = 'fba_ledger'
    and ledger_state.status = 'success' and ledger_state.current_success_run_id = velocity_state.current_success_run_id
  left join public.source_sync_runs inventory_run
    on inventory_run.id = inventory_state.current_success_run_id and inventory_run.marketplace_id = snapshot.marketplace_id
    and inventory_run.source = 'fba_inventory' and inventory_run.status = 'success'
    and inventory_run.data_source_mode = snapshot.source
  left join public.source_sync_runs ledger_run
    on ledger_run.id = ledger_state.current_success_run_id and ledger_run.marketplace_id = snapshot.marketplace_id
    and ledger_run.source = 'fba_ledger' and ledger_run.status = 'success'
    and ledger_run.data_source_mode = snapshot.source
  left join public.replenishment_settings global_settings
    on global_settings.marketplace_id = snapshot.marketplace_id and global_settings.sku is null
  where snapshot.marketplace_id = p_marketplace_id and snapshot.profile_id = p_profile_id and snapshot.source = p_source;
$$;

revoke all on function public.ads_budget_review_snapshot(text, text, text) from public, anon, authenticated;
grant execute on function public.ads_budget_review_snapshot(text, text, text) to service_role;
