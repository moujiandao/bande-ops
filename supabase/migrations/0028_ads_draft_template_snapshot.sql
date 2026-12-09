-- Preserve the naming templates used when the operator created a draft.
alter table public.ads_campaign_drafts add column campaign_template text;
alter table public.ads_campaign_drafts add column ad_group_template text;
