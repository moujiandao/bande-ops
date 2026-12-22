-- Reserve request order before provider work, then compare it when saving.
create sequence public.rnd_summary_request_order;
alter table public.rnd_card_summaries add column request_order bigint not null default 0;

create function public.begin_rnd_summary(
  p_actor uuid, p_card_id uuid, p_lane text, p_source_updated_at timestamptz,
  p_card_updated_at timestamptz
) returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then
    raise insufficient_privilege;
  end if;
  if not exists (select from public.rnd_cards where id = p_card_id
    and swimlane = p_lane and content_updated_at = p_source_updated_at
    and updated_at = p_card_updated_at) then
    raise sqlstate 'P0002' using message = 'Card changed';
  end if;
  return nextval('public.rnd_summary_request_order');
end;
$$;
revoke all on function public.begin_rnd_summary(uuid,uuid,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.begin_rnd_summary(uuid,uuid,text,timestamptz,timestamptz) to service_role;

create function public.save_rnd_summary(
  p_actor uuid, p_card_id uuid, p_lane text, p_source_updated_at timestamptz,
  p_card_updated_at timestamptz,
  p_request_order bigint, p_short_summary text, p_summary_markdown text,
  p_checklist_json jsonb, p_model text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  card public.rnd_cards%rowtype;
  saved public.rnd_card_summaries%rowtype;
begin
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then
    raise insufficient_privilege;
  end if;
  select * into card from public.rnd_cards where id = p_card_id for update;
  if not found or card.swimlane is distinct from p_lane
    or card.content_updated_at is distinct from p_source_updated_at
    or card.updated_at is distinct from p_card_updated_at then
    raise sqlstate 'P0002' using message = 'Card changed';
  end if;
  if p_request_order is null or p_request_order <= 0 or
    p_short_summary is null or length(p_short_summary) not between 1 and 300 or
    p_summary_markdown is null or length(p_summary_markdown) not between 1 and 6000 or
    jsonb_typeof(p_checklist_json) is distinct from 'array' or
    jsonb_array_length(p_checklist_json) not between 4 and 5 or
    p_model is null or btrim(p_model) = '' then
    raise invalid_parameter_value;
  end if;
  insert into public.rnd_card_summaries
    (card_id, swimlane, short_summary, summary_markdown, checklist_json, model,
     source_updated_at, request_order)
  values (p_card_id, p_lane, p_short_summary, p_summary_markdown, p_checklist_json,
          p_model, p_source_updated_at, p_request_order)
  on conflict (card_id, swimlane) do update set
    short_summary = excluded.short_summary,
    summary_markdown = excluded.summary_markdown,
    checklist_json = excluded.checklist_json,
    model = excluded.model,
    source_updated_at = excluded.source_updated_at,
    request_order = excluded.request_order,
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
revoke all on function public.save_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint,text,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.save_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint,text,text,jsonb,text) to service_role;

-- Preserve the existing board fields while projecting only the current lane summary.
create or replace function public.read_rnd_board()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id, 'title', c.title, 'swimlane', c.swimlane,
      'is_archived', c.is_archived, 'updated_at', c.updated_at,
      'content_updated_at', c.content_updated_at,
      'summary', case when s.id is null then null else jsonb_build_object(
        'short_summary', s.short_summary, 'checklist_json', s.checklist_json,
        'source_updated_at', s.source_updated_at) end
    ) order by c.archived_at desc nulls last, c.position, c.id
  ), '[]'::jsonb)
  from public.rnd_cards c
  left join public.rnd_card_summaries s on s.card_id = c.id and s.swimlane = c.swimlane;
$$;
