-- Operator-authored target candidates, kept with the draft's optimistic version.
create function public.valid_ads_draft_targets(targets jsonb, targeting text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare item jsonb; target_type text; target_value text; target_key text; seen text[] := '{}';
begin
  if jsonb_typeof(targets) is distinct from 'array' then return false; end if;
  if jsonb_array_length(targets) > 50 or (targeting <> 'manual' and jsonb_array_length(targets) > 0) then return false; end if;
  for item in select value from jsonb_array_elements(targets) loop
    if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'type') is distinct from 'string' or jsonb_typeof(item->'value') is distinct from 'string' then return false; end if;
    target_type := item->>'type'; target_value := item->>'value';
    if target_type not in ('broad','phrase','exact','asin') or length(trim(target_value)) not between 1 and 200 or target_value <> trim(target_value) then return false; end if;
    if target_type = 'asin' and target_value !~ '^[A-Z0-9]{10}$' then return false; end if;
    target_key := target_type || ':' || lower(target_value);
    if target_key = any(seen) then return false; end if;
    seen := array_append(seen, target_key);
  end loop;
  return true;
end;
$$;
alter table public.ads_campaign_drafts add column targets jsonb not null default '[]'::jsonb;
alter table public.ads_campaign_drafts add constraint ads_campaign_drafts_targets_valid
  check (public.valid_ads_draft_targets(targets, targeting));
