\set ON_ERROR_STOP on
begin;
set local role service_role;
insert into public.ads_membership_snapshots
  (marketplace_id, profile_id, source, status, synced_at, expires_at, memberships)
values ('TEST_MARKET', 'TEST_PROFILE', 'fake', 'incomplete', now(), now() + interval '1 hour', '[]');
do $$ begin
  begin
    update public.ads_membership_snapshots set status = 'complete' where marketplace_id = 'TEST_MARKET';
    raise exception 'Empty successful mirror allowed';
  exception when check_violation then null;
  end;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin
    perform * from public.ads_membership_snapshots;
    raise exception 'Authenticated direct snapshot read allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.ads_membership_snapshots set status = 'incomplete' where marketplace_id = 'TEST_MARKET';
    raise exception 'Authenticated snapshot update allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform * from public.ads_membership_snapshots;
    raise exception 'Anonymous snapshot read allowed';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
