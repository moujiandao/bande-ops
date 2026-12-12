alter table public.ads_campaign_drafts
  add column evidence_start date,
  add column evidence_end date,
  add constraint ads_campaign_drafts_evidence_dates_check check (
    (evidence_start is null and evidence_end is null)
    or (evidence_start is not null and evidence_end is not null and evidence_start <= evidence_end)
  );
