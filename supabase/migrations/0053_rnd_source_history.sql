-- A generation identifies the source that produced its notes and summaries.
create table public.rnd_card_sources (
  card_id uuid not null references public.rnd_cards(id) on delete cascade,
  source_generation bigint not null,
  google_doc_id text check (google_doc_id is null or google_doc_id ~ '^[A-Za-z0-9_-]{20,200}$'),
  content_json jsonb,
  content_text text,
  content_updated_at timestamptz,
  changed_at timestamptz not null default clock_timestamp(),
  primary key (card_id, source_generation),
  check (google_doc_id is null or (content_json is null and content_text is null and content_updated_at is null))
);
alter table public.rnd_card_sources enable row level security;
revoke all on public.rnd_card_sources from public, anon, authenticated;
grant select on public.rnd_card_sources to authenticated;
create policy rnd_sources_read on public.rnd_card_sources for select to authenticated
  using (exists (select from public.profiles where id = auth.uid() and role in ('owner','staff')));

create or replace function public.change_rnd_doc(p_actor uuid, p_card_id uuid,
  p_expected_update timestamptz, p_doc_id text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare card public.rnd_cards%rowtype;
begin
  perform pg_advisory_xact_lock(48, 43);
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then raise insufficient_privilege; end if;
  if p_doc_id is not null and p_doc_id !~ '^[A-Za-z0-9_-]{20,200}$' then raise invalid_parameter_value; end if;
  select * into card from public.rnd_cards where id = p_card_id for update;
  if not found or card.updated_at is distinct from p_expected_update then raise sqlstate 'P0002' using message = 'Card changed'; end if;
  if card.google_doc_id is not distinct from p_doc_id then return card.updated_at; end if;
  insert into public.rnd_card_sources
    (card_id, source_generation, google_doc_id, content_json, content_text, content_updated_at)
  values (p_card_id, card.source_generation, card.google_doc_id,
    case when card.google_doc_id is null then card.content_json end,
    case when card.google_doc_id is null then card.content_text end,
    case when card.google_doc_id is null then card.content_updated_at end);
  update public.rnd_cards set google_doc_id = p_doc_id, source_generation = source_generation + 1,
    updated_at = greatest(clock_timestamp(), card.updated_at + interval '1 microsecond')
    where id = p_card_id returning updated_at into card.updated_at;
  return card.updated_at;
end;
$$;
