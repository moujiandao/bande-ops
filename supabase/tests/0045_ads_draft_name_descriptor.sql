-- Run after migration 0045 against isolated Supabase. Every change rolls back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
update public.profiles set role = 'owner' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
insert into public.ads_campaign_drafts (id, marketplace_id, sku, targeting, campaign_name, ad_group_name)
values ('33333333-3333-4333-8333-333333333333', 'DESCRIPTOR_TEST', 'SKU', 'manual', 'Legacy campaign', 'Legacy group');

do $$
begin
  begin
    update public.ads_campaign_drafts
      set campaign_template = '{sku} {targeting} {descriptor}'
      where id = '33333333-3333-4333-8333-333333333333';
    raise exception 'Template accepted without descriptor';
  exception when check_violation then null;
  end;
end $$;

update public.ads_campaign_drafts
  set campaign_template = '{sku} {targeting} {descriptor}', name_descriptor = 'brand'
  where id = '33333333-3333-4333-8333-333333333333';

reset role;
set local request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
set local role authenticated;
do $$
begin
  if (select name_descriptor from public.ads_campaign_drafts
      where id = '33333333-3333-4333-8333-333333333333') is distinct from 'brand' then
    raise exception 'Staff cannot read stored descriptor';
  end if;
  begin
    update public.ads_campaign_drafts set name_descriptor = repeat('A', 61)
      where id = '33333333-3333-4333-8333-333333333333';
    raise exception 'Overlong descriptor accepted';
  exception when check_violation then null;
  end;
end $$;

reset role;
set local role anon;
do $$
begin
  begin
    perform name_descriptor from public.ads_campaign_drafts;
    raise exception 'Anonymous descriptor read allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
