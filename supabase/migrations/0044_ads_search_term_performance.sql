-- Only a reconciled complete capture can carry aggregate performance.
alter table public.ads_search_term_observations
  add column performance_totals jsonb,
  add check (
    performance_totals is null or (
      captured_rows = total_rows and jsonb_typeof(performance_totals) = 'object'
    )
  );
