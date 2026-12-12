alter table public.ads_campaign_drafts
  add column name_descriptor text,
  add constraint ads_campaign_drafts_name_descriptor_check check (
    (name_descriptor is not null) = (
      strpos(coalesce(campaign_template, ''), '{descriptor}') > 0
      or strpos(coalesce(ad_group_template, ''), '{descriptor}') > 0
    )
    and (
      name_descriptor is null
      or (
        name_descriptor !~ '^[[:space:]]|[[:space:]]$'
        and char_length(name_descriptor) between 1 and 60
        and name_descriptor !~ E'[\r\n\u0085\u2028\u2029]'
      )
    )
  );
