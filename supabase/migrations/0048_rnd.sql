-- One shared operational board. Content has its own clock, initially unset.
create table public.rnd_cards (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200 and title ~ '[^[:space:]]'),
  swimlane text not null check (swimlane in ('ideas','supplier','production','launched')),
  position bigint not null check (position > 0),
  is_archived boolean not null default false,
  archived_at timestamptz,
  content_json jsonb check (jsonb_typeof(content_json) = 'object'),
  content_text text,
  content_updated_at timestamptz,
  -- Keep the original actor ID even if their account is later deleted.
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_archived = (archived_at is not null)),
  unique (is_archived, swimlane, position) deferrable initially immediate
);

create table public.rnd_card_images (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.rnd_cards(id) on delete cascade,
  storage_path text not null unique check (btrim(storage_path) <> ''),
  mime_type text not null check (mime_type ~ '^image/[^[:space:]]+$'),
  created_at timestamptz not null default now()
);
create index rnd_images_by_card on public.rnd_card_images(card_id);

create table public.rnd_card_summaries (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.rnd_cards(id) on delete cascade,
  swimlane text not null check (swimlane in ('ideas','supplier','production','launched')),
  short_summary text not null,
  summary_markdown text not null,
  checklist_json jsonb not null check (jsonb_typeof(checklist_json) = 'array'),
  model text not null check (btrim(model) <> ''),
  source_updated_at timestamptz not null,
  generated_at timestamptz not null default now(),
  unique (card_id, swimlane)
);

alter table public.rnd_cards enable row level security;
alter table public.rnd_card_images enable row level security;
alter table public.rnd_card_summaries enable row level security;
revoke all on public.rnd_cards, public.rnd_card_images, public.rnd_card_summaries
  from public, anon, authenticated;
grant select on public.rnd_cards, public.rnd_card_images, public.rnd_card_summaries to authenticated;

create policy rnd_cards_read on public.rnd_cards for select to authenticated
  using (exists (select from public.profiles where id = auth.uid() and role in ('owner','staff')));
create policy rnd_images_read on public.rnd_card_images for select to authenticated
  using (exists (select from public.profiles where id = auth.uid() and role in ('owner','staff')));
create policy rnd_summaries_read on public.rnd_card_summaries for select to authenticated
  using (exists (select from public.profiles where id = auth.uid() and role in ('owner','staff')));

-- Return one snapshot with only the fields the board renders. RLS still
-- applies, and the PostgREST row cap does not truncate the card list.
create function public.read_rnd_board()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', id, 'title', title, 'swimlane', swimlane,
      'is_archived', is_archived, 'updated_at', updated_at
    ) order by archived_at desc nulls last, position, id
  ), '[]'::jsonb)
  from public.rnd_cards;
$$;
revoke all on function public.read_rnd_board() from public, anon;
grant execute on function public.read_rnd_board() to authenticated;

-- Only this narrow RPC can write. As table owner it must enforce membership
-- itself. Never accept creator, position, timestamps or content as new values.
create function public.change_rnd_card(
  operation text, card_id uuid default null, expected_update timestamptz default null,
  new_title text default null, destination text default null, neighbor_id uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  card public.rnd_cards%rowtype;
  neighbor public.rnd_cards%rowtype;
  changed timestamptz;
  parking boolean := operation = 'archive';
  next_position bigint;
begin
  -- Serialize appends and swaps on this two-user board. Gaps are harmless.
  perform pg_advisory_xact_lock(48, 43);
  if not exists (select from public.profiles where id = actor and role in ('owner','staff')) then
    raise insufficient_privilege;
  end if;
  if operation in ('create','rename') and
     (new_title is null or new_title !~ '[^[:space:]]' or char_length(new_title) > 200) then
    raise invalid_parameter_value;
  end if;

  changed := clock_timestamp();
  if operation = 'create' then
    insert into public.rnd_cards (title, swimlane, position, created_by, created_at, updated_at)
    select btrim(new_title), 'ideas', coalesce(max(position),0)+1, actor, changed, changed
    from public.rnd_cards where swimlane = 'ideas' and not is_archived;
    return;
  end if;

  select * into card from public.rnd_cards where id = card_id;
  if not found or card.updated_at is distinct from expected_update then
    raise sqlstate 'P0002' using message = 'Board changed';
  end if;
  changed := greatest(changed, card.updated_at + interval '1 microsecond');

  if operation = 'rename' then
    update public.rnd_cards set title = btrim(new_title), updated_at = changed where id = card.id;
  elsif operation in ('up','down') and not card.is_archived then
    select * into neighbor from public.rnd_cards
    where not is_archived and swimlane = card.swimlane
      and case when operation = 'up' then position < card.position else position > card.position end
    order by abs(position - card.position) limit 1;
    if not found or neighbor.id is distinct from neighbor_id then
      raise sqlstate 'P0002' using message = 'Board changed';
    end if;
    -- The deferrable unique constraint checks both new positions together.
    update public.rnd_cards
    set position = case when id = card.id then neighbor.position else card.position end,
        updated_at = greatest(changed, updated_at + interval '1 microsecond')
    where id in (card.id, neighbor.id);
  elsif (parking and not card.is_archived)
     or (operation = 'restore' and card.is_archived)
     or (operation = 'move' and not card.is_archived and destination <> card.swimlane) then
    if parking then destination := card.swimlane; end if;
    if destination is null or destination not in ('ideas','supplier','production','launched') then
      raise invalid_parameter_value;
    end if;
    select coalesce(max(position),0)+1 into next_position from public.rnd_cards
    where swimlane = destination and is_archived = parking;
    update public.rnd_cards set swimlane = destination, position = next_position,
      is_archived = parking, archived_at = case when parking then changed end,
      updated_at = changed where id = card.id;
  else
    raise invalid_parameter_value;
  end if;
end;
$$;
revoke all on function public.change_rnd_card(text,uuid,timestamptz,text,text,uuid) from public, anon;
grant execute on function public.change_rnd_card(text,uuid,timestamptz,text,text,uuid) to authenticated;
