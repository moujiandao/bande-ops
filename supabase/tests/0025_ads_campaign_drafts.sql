-- Run after migration 0025 on an isolated PostgreSQL instance with Supabase roles.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if has_table_privilege('anon', 'public.ads_campaign_drafts', 'select')
    or has_table_privilege('anon', 'public.ads_campaign_drafts', 'insert')
    or has_table_privilege('authenticated', 'public.ads_campaign_drafts', 'delete')
    or not has_table_privilege('authenticated', 'public.ads_campaign_drafts', 'insert')
    or not has_table_privilege('authenticated', 'public.ads_campaign_drafts', 'update')
  then raise exception 'Unexpected draft privileges'; end if;
end $$;
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
insert into public.ads_campaign_drafts (id, sku, targeting, campaign_name, ad_group_name)
values ('11111111-1111-4111-8111-111111111111', 'SKU', 'manual', 'Campaign', 'Group');
update public.ads_campaign_drafts set notes = 'saved' where id = '11111111-1111-4111-8111-111111111111' and version = 1;
do $$ begin
  if not exists (select 1 from public.ads_campaign_drafts where id = '11111111-1111-4111-8111-111111111111' and notes = 'saved' and version = 2 and updated_by = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then
    raise exception 'Draft update, version, or actor incorrect';
  end if;
  update public.ads_campaign_drafts set notes = 'stale' where id = '11111111-1111-4111-8111-111111111111' and version = 1;
  if found then raise exception 'Stale version accepted'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform * from public.ads_campaign_drafts;
    raise exception 'Anonymous read allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
