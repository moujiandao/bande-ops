-- 0047_ads_campaign_metadata.sql
-- Extend the ads_campaigns synced mirror with campaign metadata already
-- returned by Amazon Advertising API v3 (/sp/campaigns/list): targeting type
-- (AUTO/MANUAL), start date, and optional end date.
--
-- All three columns are nullable so existing rows remain valid until the next
-- sync and absent/unknown values stay NULL (never fabricated).

alter table public.ads_campaigns
  add column if not exists targeting_type text
    check (targeting_type in ('automatic', 'manual')),
  add column if not exists start_date date,
  add column if not exists end_date date;

comment on column public.ads_campaigns.targeting_type is
  'Sponsored Products targeting type (automatic | manual). NULL = UNKNOWN / not yet synced.';
comment on column public.ads_campaigns.start_date is
  'Campaign start date (YYYY-MM-DD) from Amazon. NULL = UNKNOWN / not yet synced.';
comment on column public.ads_campaigns.end_date is
  'Campaign end date (YYYY-MM-DD) from Amazon. NULL = no end date set.';
