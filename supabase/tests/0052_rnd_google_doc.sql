-- Run on a disposable database after migration 0053.
\set ON_ERROR_STOP on
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
update public.profiles set role = 'owner' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
update public.profiles set role = 'staff' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
insert into public.rnd_cards (id,title,swimlane,position,created_by,updated_at,content_updated_at,content_json,content_text)
select 'cccccccc-cccc-4ccc-8ccc-cccccccccccc','Idea','ideas',coalesce(max(position),0)+1,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',now(),now(),'{"type":"doc","content":[]}','Old note'
from public.rnd_cards where swimlane = 'ideas' and not is_archived;
insert into public.rnd_card_summaries
  (card_id,swimlane,short_summary,summary_markdown,checklist_json,model,source_updated_at)
select id,swimlane,'Old brief','Old evidence','[]','deepseek-flash',content_updated_at
from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
select updated_at as old_version, content_updated_at as content_version
from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' \gset

select ok(not has_function_privilege('authenticated',
  'public.change_rnd_doc(uuid,uuid,timestamptz,text)', 'execute'), 'browser cannot write source directly');
select lives_ok(format($$select public.change_rnd_doc('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', %L, 'abcdefghijklmnopqrstuvwxyz123456')$$,
  :'old_version'), 'staff can link');
select is((select source_generation from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  1::bigint, 'source generation advances');
select is((select content_text from public.rnd_card_sources where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  and source_generation = 0), 'Old note', 'scratchpad notes are snapshotted under their original generation');
select is((select google_doc_id from public.rnd_card_sources where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  and source_generation = 0), null::text, 'original source was the scratchpad');
select is((select count(*) from public.rnd_card_summaries where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  1::bigint, 'old summary is retained');
select is((select row->'summary' from jsonb_array_elements(public.read_rnd_board()) row
  where row->>'id' = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc')::text,
  'null', 'linked board hides old summary');
select throws_ok(format($$select public.save_rnd_content('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', %L, '{"type":"doc","content":[]}'::jsonb, 'Changed')$$,
  :'content_version'), 'P0002', null, 'linked scratchpad is guarded');
select throws_ok(format($$select public.change_rnd_doc('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', %L, null)$$,
  :'old_version'), 'P0002', null, 'stale source change is rejected');
select updated_at as linked_version from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' \gset
select lives_ok(format($$select public.change_rnd_doc('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', %L, 'replacementDocumentId1234567890')$$,
  :'linked_version'), 'owner can replace a link');
select is((select google_doc_id from public.rnd_card_sources where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  and source_generation = 1), 'abcdefghijklmnopqrstuvwxyz123456', 'replaced Doc keeps its identity');
select is((select content_text from public.rnd_card_sources where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  and source_generation = 1), null::text, 'linked generation does not claim scratchpad notes');
select updated_at as replacement_version from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' \gset
select lives_ok(format($$select public.change_rnd_doc('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', %L, null)$$,
  :'replacement_version'), 'owner can unlink');
select is((select google_doc_id from public.rnd_card_sources where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  and source_generation = 2), 'replacementDocumentId1234567890', 'unlinked Doc keeps its identity');
select is((select content_text from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  'Old note', 'scratchpad is retained');
select is((select source_generation from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  3::bigint, 'unlink creates a new source generation');
select * from finish();
rollback;
