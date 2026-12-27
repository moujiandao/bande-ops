-- Run on a disposable database after migration 0052.
\set ON_ERROR_STOP on
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
update public.profiles set role = 'owner' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into public.rnd_cards (id,title,swimlane,position,created_by,updated_at,content_updated_at,content_json,content_text)
select 'cccccccc-cccc-4ccc-8ccc-cccccccccccc','Idea','ideas',coalesce(max(position),0)+1,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',now(),now(),'{"type":"doc","content":[]}','Note'
from public.rnd_cards where swimlane = 'ideas' and not is_archived;
select updated_at as board_version, content_updated_at as content_version
from public.rnd_cards where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' \gset

select ok(not has_function_privilege('authenticated',
  'public.save_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint,bigint,text,text,jsonb,text)',
  'execute'), 'browser client cannot write summaries');
select ok(not has_function_privilege('authenticated',
  'public.begin_rnd_summary(uuid,uuid,text,timestamptz,timestamptz,bigint)',
  'execute'), 'browser client cannot reserve request order');

select public.begin_rnd_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc','ideas', :'content_version', :'board_version', 0) as first_order \gset
select public.begin_rnd_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc','ideas', :'content_version', :'board_version', 0) as second_order \gset
insert into public.rnd_card_summaries
  (card_id,swimlane,short_summary,summary_markdown,checklist_json,model,source_updated_at)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','supplier','Earlier supplier brief',
  'Supplier details','[]','deepseek-flash',:'content_version');
select lives_ok(format($$select public.save_rnd_summary(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc','ideas', %L, %L, 0, %s,
  'Newer','Newer details',jsonb_build_array(1,2,3,4,5),'deepseek-flash')$$,
  :'content_version', :'board_version', :'second_order'), 'newer request saves');
select throws_ok(format($$select public.save_rnd_summary(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc','ideas', %L, %L, 0, %s,
  'Older','Older details',jsonb_build_array(1,2,3,4,5),'deepseek-flash')$$,
  :'content_version', :'board_version', :'first_order'), 'P0002', null,
  'older response cannot replace newer one');
select is((select short_summary from public.rnd_card_summaries
  where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' and swimlane = 'ideas'),
  'Newer', 'latest summary remains active');
select throws_ok(format($$select public.save_rnd_summary(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc','supplier', %L, %L, 0, %s,
  'Other lane','Other details',jsonb_build_array(1,2,3,4,5),'deepseek-flash')$$,
  :'content_version', :'board_version', :'second_order'), 'P0002', null,
  'wrong lane is rejected');
select is((select count(*) from public.rnd_card_summaries
  where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 2::bigint,
  'one summary per lane remains');
select is((select short_summary from public.rnd_card_summaries
  where card_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' and swimlane = 'supplier'),
  'Earlier supplier brief', 'other lane remains unchanged');
select * from finish();
rollback;
