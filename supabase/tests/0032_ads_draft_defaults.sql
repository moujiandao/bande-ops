-- Run after migration 0032 against an isolated Supabase-compatible database.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if has_table_privilege('anon','public.ads_draft_defaults','select') or
     has_table_privilege('anon','public.ads_draft_defaults','insert') or
     has_table_privilege('authenticated','public.ads_draft_defaults','delete') or
     not has_table_privilege('authenticated','public.ads_draft_defaults','insert') then
    raise exception 'Unexpected draft default privileges';
  end if;
end $$;
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
insert into public.ads_draft_defaults (marketplace_id,bidding_strategy,daily_budget,default_bid) values ('TEST','fixed',25,0.75);
do $$ begin
  if not exists (select 1 from public.ads_draft_defaults where marketplace_id='TEST' and daily_budget=25 and updated_by='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then raise exception 'Saved defaults or actor missing'; end if;
  begin update public.ads_draft_defaults set daily_budget=0 where marketplace_id='TEST'; raise exception 'Zero budget accepted'; exception when check_violation then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform * from public.ads_draft_defaults; raise exception 'Anonymous read allowed'; exception when insufficient_privilege then null; end;
end $$;
rollback;
