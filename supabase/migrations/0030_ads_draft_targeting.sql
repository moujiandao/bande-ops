-- Additional operator-authored draft details, independent of live Ads writes.
alter table public.ads_campaign_drafts add column bidding_strategy text
  check (bidding_strategy in ('dynamic-down-only', 'dynamic-up-and-down', 'fixed'));
alter table public.ads_campaign_drafts add column target_notes text not null default ''
  check (length(target_notes) <= 5000);
