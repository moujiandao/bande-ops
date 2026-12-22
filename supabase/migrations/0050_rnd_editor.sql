-- Private R&D images are addressed by stable row IDs, never by signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rnd-card-images', 'rnd-card-images', false, 4194304,
  array['image/png','image/jpeg','image/gif','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create index rnd_cards_content_search on public.rnd_cards
  using gin (to_tsvector('english', coalesce(content_text, '')));

create function public.register_rnd_image(p_actor uuid, p_card_id uuid, p_image_id uuid, p_mime_type text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then
    raise insufficient_privilege;
  end if;
  if not exists (select from public.rnd_cards where id = p_card_id) then
    raise sqlstate 'P0002' using message = 'Card missing';
  end if;
  if p_mime_type not in ('image/png','image/jpeg','image/gif','image/webp') then
    raise invalid_parameter_value;
  end if;
  insert into public.rnd_card_images (id, card_id, storage_path, mime_type)
  values (p_image_id, p_card_id, p_card_id::text || '/' || p_image_id::text, p_mime_type);
end;
$$;
revoke all on function public.register_rnd_image(uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.register_rnd_image(uuid,uuid,uuid,text) to service_role;

create function public.save_rnd_content(
  p_actor uuid, p_card_id uuid, p_expected_update timestamptz, p_content_json jsonb, p_content_text text
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  current_version timestamptz;
  next_version timestamptz;
  image_node jsonb;
  image_id uuid;
begin
  if not exists (select from public.profiles where id = p_actor and role in ('owner','staff')) then
    raise insufficient_privilege;
  end if;
  select content_updated_at into current_version from public.rnd_cards where id = p_card_id for update;
  if not found or current_version is distinct from p_expected_update then
    raise sqlstate 'P0002' using message = 'Content changed';
  end if;
  if p_content_json is null or p_content_json->>'type' <> 'doc'
    or jsonb_typeof(p_content_json->'content') <> 'array'
    or length(p_content_json::text) > 500000 or length(p_content_text) > 200000 then
    raise invalid_parameter_value;
  end if;
  for image_node in select value from jsonb_path_query(p_content_json, '$.** ? (@.type == "image")') value loop
    if jsonb_typeof(image_node->'attrs') <> 'object'
      or (image_node->'attrs'->>'src') !~ '^rnd-image:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise invalid_parameter_value;
    end if;
    image_id := substring(image_node->'attrs'->>'src' from 11)::uuid;
    if not exists (select from public.rnd_card_images where id = image_id and card_id = p_card_id) then
      raise invalid_parameter_value;
    end if;
  end loop;
  next_version := greatest(clock_timestamp(), coalesce(current_version + interval '1 microsecond', '-infinity'::timestamptz));
  update public.rnd_cards set content_json = p_content_json, content_text = p_content_text,
    content_updated_at = next_version where id = p_card_id;
  return next_version;
end;
$$;
revoke all on function public.save_rnd_content(uuid,uuid,timestamptz,jsonb,text) from public, anon, authenticated;
grant execute on function public.save_rnd_content(uuid,uuid,timestamptz,jsonb,text) to service_role;
