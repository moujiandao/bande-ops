-- Run on a disposable database with migration 0050 applied.
\set ON_ERROR_STOP on
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
update public.profiles set role = 'owner' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
update public.profiles set role = 'staff' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
insert into public.rnd_cards (id,title,swimlane,position,created_by)
select id::uuid, title, 'ideas', latest + offset_by, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
from (values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','First',1),
             ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','Second',2)) as cards(id,title,offset_by)
cross join (select coalesce(max(position),0) as latest from public.rnd_cards where swimlane='ideas') as positions;
insert into public.rnd_card_images(id,card_id,storage_path,mime_type) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','cccccccc-cccc-4ccc-8ccc-cccccccccccc','cccccccc-cccc-4ccc-8ccc-cccccccccccc/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','image/png');

select ok((select not public from storage.buckets where id = 'rnd-card-images'), 'image bucket is private');
select ok(not has_function_privilege('authenticated','public.save_rnd_content(uuid,uuid,timestamptz,jsonb,text)','execute'), 'clients cannot bypass content validator');
select ok(not has_function_privilege('authenticated','public.register_rnd_image(uuid,uuid,uuid,text)','execute'), 'clients cannot forge image metadata');
select lives_ok($$select public.save_rnd_content(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', null,
  '{"type":"doc","content":[{"type":"image","attrs":{"src":"rnd-image:eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"}}]}',
  '[Image]')$$, 'first content save works');
select content_updated_at as first_version from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' \gset
select throws_ok($$select public.save_rnd_content(
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', null,
  '{"type":"doc","content":[]}', '')$$, 'P0002', null, 'stale staff edit cannot overwrite owner edit');
select lives_ok(format($$select public.save_rnd_content(
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', %L,
  '{"type":"doc","content":[]}', '')$$, :'first_version'), 'staff saves against current version');
select throws_ok($$select public.save_rnd_content(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd', null,
  '{"type":"doc","content":[{"type":"image","attrs":{"src":"rnd-image:eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"}}]}',
  '[Image]')$$, '22023', null, 'image cannot be referenced by another card');
select throws_ok($$select public.save_rnd_content(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd', null,
  '{"type":"doc","content":[{"type":"image","attrs":{"src":"https://example.com/image.png"}}]}',
  '[Image]')$$, '22023', null, 'remote image URL is rejected');
select throws_ok($$select public.register_rnd_image(
  'ffffffff-ffff-4fff-8fff-ffffffffffff',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  '11111111-1111-4111-8111-111111111111','image/png')$$,
  '42501', null, 'unknown actor cannot register image');
select * from finish();
rollback;
