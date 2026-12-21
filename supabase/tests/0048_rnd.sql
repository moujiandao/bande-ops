-- Run on a disposable Supabase database with migration 0048 applied.
\set ON_ERROR_STOP on
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
update public.profiles set role = 'owner' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
delete from public.profiles where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select lives_ok($$select public.change_rnd_card('create', new_title => ' First ')$$, 'owner creates');
select id as first_id, updated_at as original from public.rnd_cards where title = 'First' \gset
select throws_ok($$select public.change_rnd_card('create', new_title => '  ')$$,
  '22023', null, 'reject blank title');
select throws_ok($$update public.rnd_cards set created_by = auth.uid()$$,
  '42501', null, 'cannot write around RPC');

set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select lives_ok($$select public.change_rnd_card('create', new_title => 'Second')$$, 'staff creates');
select id as second_id, updated_at as second_version from public.rnd_cards where title = 'Second' \gset
select ok((select a.position < b.position from public.rnd_cards a, public.rnd_cards b
  where a.id = :'first_id' and b.id = :'second_id'), 'new ideas append');
select throws_ok(format('select public.change_rnd_card(''up'',%L,%L,neighbor_id => %L)',
  :'second_id', :'second_version', :'second_id'), 'P0002', null, 'reject changed neighbor');
select public.change_rnd_card('up', :'second_id', :'second_version', neighbor_id => :'first_id');
select ok((select a.position > b.position from public.rnd_cards a, public.rnd_cards b
  where a.id = :'first_id' and b.id = :'second_id'), 'staff swaps both positions');
select throws_ok(format('select public.change_rnd_card(''rename'',%L,%L,''Lost edit'')',
  :'first_id', :'original'), 'P0002', null, 'swap invalidates both versions');

select public.change_rnd_card('rename', id, updated_at, 'Revised') from public.rnd_cards where id = :'first_id';
select public.change_rnd_card('move', id, updated_at, destination => 'production')
  from public.rnd_cards where id = :'first_id';
select public.change_rnd_card('archive', id, updated_at) from public.rnd_cards where id = :'first_id';
select ok((select is_archived and archived_at is not null and swimlane = 'production'
  from public.rnd_cards where id = :'first_id'), 'archive remembers previous lane');
select throws_ok(format('select public.change_rnd_card(''move'',id,updated_at,destination => ''ideas'')
  from public.rnd_cards where id = %L', :'first_id'), '22023', null, 'archived cards require restore');
select public.change_rnd_card('restore', id, updated_at, destination => 'ideas')
  from public.rnd_cards where id = :'first_id';
select ok((select a.position > b.position and a.swimlane = 'ideas' and not a.is_archived
  and a.archived_at is null and a.title = 'Revised' and a.content_updated_at is null
  and a.created_by = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  from public.rnd_cards a, public.rnd_cards b where a.id = :'first_id' and b.id = :'second_id'),
  'restore appends and preserves original author and content clock');

reset role;
insert into public.rnd_card_images(card_id, storage_path, mime_type)
  values (:'first_id','rnd/example.png','image/png');
insert into public.rnd_card_summaries(card_id, swimlane, short_summary, summary_markdown, checklist_json, model, source_updated_at)
  values (:'first_id','ideas','Brief','Description','[]','test',now());
select throws_ok(format('insert into public.rnd_card_summaries
  (card_id, swimlane, short_summary, summary_markdown, checklist_json, model, source_updated_at)
  values (%L,''ideas'',''Brief'',''Description'',''[]'',''test'',now())', :'first_id'),
  '23505', null, 'one summary per card and lane');

set local role authenticated;
select ok(exists(select from public.rnd_card_images where card_id = :'first_id')
  and exists(select from public.rnd_card_summaries where card_id = :'first_id'), 'known staff can read related rows');
set local request.jwt.claim.sub = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
select is((select count(*) from public.rnd_cards), 0::bigint, 'no profile sees no cards');
select is((select count(*) from public.rnd_card_images), 0::bigint, 'no profile sees no images');
select is((select count(*) from public.rnd_card_summaries), 0::bigint, 'no profile sees no summaries');
select throws_ok($$select public.change_rnd_card('create', new_title => 'Blocked')$$,
  '42501', null, 'no profile cannot create');
reset role;
insert into public.rnd_cards(title, swimlane, position, created_by)
select 'Overflow ' || position, 'supplier', position, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
from generate_series(1, 1000) position;
set local role authenticated;
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select is(jsonb_array_length(public.read_rnd_board()), 1002, 'board reads more than the PostgREST row cap');
set local request.jwt.claim.sub = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
select is(public.read_rnd_board(), '[]'::jsonb, 'board snapshot respects RLS for missing profiles');
reset role;
select lives_ok($$delete from auth.users where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  'a card does not prevent deleting its author account');
select is((select created_by from public.rnd_cards where id = :'first_id'),
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'original actor ID survives account deletion');

select ok(not has_table_privilege('anon','public.rnd_cards','select')
  and not has_function_privilege('anon','public.read_rnd_board()','execute')
  and not has_function_privilege('anon','public.change_rnd_card(text,uuid,timestamptz,text,text,uuid)','execute'),
  'anonymous clients cannot read or mutate');
select * from finish();
rollback;
