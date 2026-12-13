alter table public.ads_search_term_observations
  drop constraint ads_search_term_observations_source_check,
  add constraint ads_search_term_observations_source_check check (
    source = 'ads-console' or (
      source = 'ads-api' and captured_rows = total_rows and performance_totals is not null
    )
  );
