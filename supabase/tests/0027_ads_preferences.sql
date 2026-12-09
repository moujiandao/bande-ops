-- Run after migrations 0026 and 0027 on an isolated Supabase-like database.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if has_table_privilege('anon', 'public.ads_sku_preferences', 'select')
    or has_table_privilege('anon', 'public.ads_draft_preferences', 'select')
    or not has_table_privilege('authenticated', 'public.ads_sku_preferences', 'insert')
    or not has_table_privilege('authenticated', 'public.ads_draft_preferences', 'update')
  then raise exception 'Unexpected preference privileges'; end if;
end $$;
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
insert into public.ads_draft_preferences (campaign_template, ad_group_template) values ('{sku} - {targeting}', '{sku} {targeting}');
insert into public.ads_sku_preferences (sku, excluded, reason) values ('SKU', true, 'No stock');
do $$ begin
  if not exists (select 1 from public.ads_sku_preferences where sku='SKU' and excluded and updated_by='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then raise exception 'SKU preference missing'; end if;
  if not exists (select 1 from public.ads_draft_preferences where updated_by='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then raise exception 'Naming preference missing'; end if;
  begin
    insert into public.ads_sku_preferences (sku, excluded, reason) values ('OTHER', true, '');
    raise exception 'Empty reason accepted';
  exception when check_violation then null;
  end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform * from public.ads_sku_preferences; raise exception 'Anonymous read allowed';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
