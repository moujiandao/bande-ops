alter table public.rnd_cards add column google_doc_id text
  check (google_doc_id is null or google_doc_id ~ '^[A-Za-z0-9_-]{20,200}$');
alter table public.rnd_cards add column source_generation bigint not null default 0;
alter table public.rnd_card_summaries add column source_generation bigint not null default 0;
alter table public.rnd_card_summaries drop constraint rnd_card_summaries_card_id_swimlane_key;
alter table public.rnd_card_summaries add constraint rnd_card_summaries_source_key
  unique (card_id, swimlane, source_generation);

create function public.change_rnd_doc(p_actor uuid, p_card_id uuid,
  p_expected_update timestamptz, p_doc_id text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare card public.rnd_cards%rowtype;
begin
  -- The existing board RPC uses this lock for versioned card changes.
  perform pg_advisory_xact_lock(48, 43);
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then raise insufficient_privilege; end if;
  if p_doc_id is not null and p_doc_id !~ '^[A-Za-z0-9_-]{20,200}$' then raise invalid_parameter_value; end if;
  select * into card from public.rnd_cards where id = p_card_id for update;
  if not found or card.updated_at is distinct from p_expected_update then raise sqlstate 'P0002' using message = 'Card changed'; end if;
  if card.google_doc_id is not distinct from p_doc_id then return card.updated_at; end if;
  update public.rnd_cards set google_doc_id = p_doc_id, source_generation = source_generation + 1,
    updated_at = greatest(clock_timestamp(), card.updated_at + interval '1 microsecond')
    where id = p_card_id returning updated_at into card.updated_at;
  return card.updated_at;
end;
$$;
revoke all on function public.change_rnd_doc(uuid,uuid,timestamptz,text) from public, anon, authenticated;
grant execute on function public.change_rnd_doc(uuid,uuid,timestamptz,text) to service_role;

-- Preserve content and image validation while adding the linked-source guard under the row lock.
create or replace function public.save_rnd_content(
  p_actor uuid, p_card_id uuid, p_expected_update timestamptz, p_content_json jsonb, p_content_text text
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare card public.rnd_cards%rowtype; next_version timestamptz; image_node jsonb; image_id uuid;
begin
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then raise insufficient_privilege; end if;
  select * into card from public.rnd_cards where id = p_card_id for update;
  if not found or card.google_doc_id is not null or card.content_updated_at is distinct from p_expected_update then
    raise sqlstate 'P0002' using message = 'Content changed'; end if;
  if p_content_json is null or p_content_json->>'type' <> 'doc' or jsonb_typeof(p_content_json->'content') <> 'array'
    or length(p_content_json::text) > 500000 or length(p_content_text) > 200000 then raise invalid_parameter_value; end if;
  for image_node in select value from jsonb_path_query(p_content_json, '$.** ? (@.type == "image")') value loop
    if jsonb_typeof(image_node->'attrs') <> 'object'
      or (image_node->'attrs'->>'src') !~ '^rnd-image:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise invalid_parameter_value; end if;
    image_id := substring(image_node->'attrs'->>'src' from 11)::uuid;
    if not exists (select from public.rnd_card_images where id = image_id and card_id = p_card_id) then raise invalid_parameter_value; end if;
  end loop;
  next_version := greatest(clock_timestamp(), coalesce(card.content_updated_at + interval '1 microsecond', '-infinity'::timestamptz));
  update public.rnd_cards set content_json = p_content_json, content_text = p_content_text,
    content_updated_at = next_version where id = p_card_id;
  return next_version;
end;
$$;

create or replace function public.register_rnd_image(p_actor uuid, p_card_id uuid, p_image_id uuid, p_mime_type text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then raise insufficient_privilege; end if;
  if not exists (select from public.rnd_cards where id = p_card_id and google_doc_id is null for update) then
    raise sqlstate 'P0002' using message = 'Card missing or linked'; end if;
  if p_mime_type not in ('image/png','image/jpeg','image/gif','image/webp') then raise invalid_parameter_value; end if;
  insert into public.rnd_card_images (id, card_id, storage_path, mime_type)
    values (p_image_id, p_card_id, p_card_id::text || '/' || p_image_id::text, p_mime_type);
end;
$$;

drop function public.begin_rnd_summary(uuid,uuid,text,timestamptz,timestamptz);
create function public.begin_rnd_summary(p_actor uuid, p_card_id uuid, p_lane text,
  p_source_updated_at timestamptz, p_card_updated_at timestamptz, p_source_generation bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then raise insufficient_privilege; end if;
  if not exists (select from public.rnd_cards where id = p_card_id and google_doc_id is null
    and swimlane = p_lane and content_updated_at = p_source_updated_at
    and updated_at = p_card_updated_at and source_generation = p_source_generation) then
    raise sqlstate 'P0002' using message = 'Card changed'; end if;
  return nextval('public.rnd_summary_request_order');
end;
$$;
revoke all on function public.begin_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint) from public, anon, authenticated;
grant execute on function public.begin_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint) to service_role;

drop function public.save_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint,text,text,jsonb,text);
create function public.save_rnd_summary(p_actor uuid, p_card_id uuid, p_lane text,
  p_source_updated_at timestamptz, p_card_updated_at timestamptz, p_source_generation bigint,
  p_request_order bigint, p_short_summary text, p_summary_markdown text,
  p_checklist_json jsonb, p_model text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare card public.rnd_cards%rowtype; saved public.rnd_card_summaries%rowtype;
begin
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then raise insufficient_privilege; end if;
  select * into card from public.rnd_cards where id = p_card_id for update;
  if not found or card.google_doc_id is not null or card.swimlane is distinct from p_lane
    or card.content_updated_at is distinct from p_source_updated_at
    or card.updated_at is distinct from p_card_updated_at
    or card.source_generation is distinct from p_source_generation then
    raise sqlstate 'P0002' using message = 'Card changed'; end if;
  if p_request_order is null or p_request_order <= 0 or
    p_short_summary is null or length(p_short_summary) not between 1 and 300 or
    p_summary_markdown is null or length(p_summary_markdown) not between 1 and 6000 or
    jsonb_typeof(p_checklist_json) is distinct from 'array' or
    jsonb_array_length(p_checklist_json) not between 4 and 5 or
    p_model is null or btrim(p_model) = '' then raise invalid_parameter_value; end if;
  insert into public.rnd_card_summaries
    (card_id, swimlane, source_generation, short_summary, summary_markdown,
     checklist_json, model, source_updated_at, request_order)
  values (p_card_id, p_lane, p_source_generation, p_short_summary, p_summary_markdown,
          p_checklist_json, p_model, p_source_updated_at, p_request_order)
  on conflict (card_id, swimlane, source_generation) do update set
    short_summary = excluded.short_summary, summary_markdown = excluded.summary_markdown,
    checklist_json = excluded.checklist_json, model = excluded.model,
    source_updated_at = excluded.source_updated_at, request_order = excluded.request_order,
    generated_at = clock_timestamp()
  where public.rnd_card_summaries.request_order < excluded.request_order
  returning * into saved;
  if not found then raise sqlstate 'P0002' using message = 'Newer summary exists'; end if;
  return jsonb_build_object('short_summary', saved.short_summary,
    'summary_markdown', saved.summary_markdown, 'checklist_json', saved.checklist_json,
    'model', saved.model, 'source_updated_at', saved.source_updated_at,
    'generated_at', saved.generated_at);
end;
$$;
revoke all on function public.save_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint,bigint,text,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.save_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint,bigint,text,text,jsonb,text) to service_role;

create or replace function public.read_rnd_board()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'title', c.title, 'swimlane', c.swimlane,
    'is_archived', c.is_archived, 'updated_at', c.updated_at,
    'content_updated_at', c.content_updated_at, 'google_doc_id', c.google_doc_id,
    'summary', case when s.id is null then null else jsonb_build_object(
      'short_summary', s.short_summary, 'checklist_json', s.checklist_json,
      'source_updated_at', s.source_updated_at) end
    ) order by c.archived_at desc nulls last, c.position, c.id), '[]'::jsonb)
  from public.rnd_cards c
  left join public.rnd_card_summaries s on s.card_id = c.id and s.swimlane = c.swimlane
    and s.source_generation = c.source_generation and c.google_doc_id is null;
$$;
