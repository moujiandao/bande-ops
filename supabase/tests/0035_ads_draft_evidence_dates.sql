\set ON_ERROR_STOP on
begin;
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
insert into public.ads_campaign_drafts (id, sku, targeting, campaign_name, ad_group_name)
values ('11111111-1111-4111-8111-111111111111', 'SKU', 'manual', 'Campaign', 'Group');
update public.ads_campaign_drafts set evidence_start = '2026-01-01', evidence_end = '2026-01-31' where id = '11111111-1111-4111-8111-111111111111';
do $$ begin
  if not exists (select 1 from public.ads_campaign_drafts where id = '11111111-1111-4111-8111-111111111111' and evidence_start = '2026-01-01' and evidence_end = '2026-01-31') then raise exception 'Range not saved'; end if;
  begin
    update public.ads_campaign_drafts set evidence_end = null where id = '11111111-1111-4111-8111-111111111111';
    raise exception 'Partial range accepted';
  exception when check_violation then null; end;
  begin
    update public.ads_campaign_drafts set evidence_end = '2025-12-31' where id = '11111111-1111-4111-8111-111111111111';
    raise exception 'Reversed range accepted';
  exception when check_violation then null; end;
end $$;
update public.ads_campaign_drafts set evidence_start = null, evidence_end = null where id = '11111111-1111-4111-8111-111111111111';
rollback;
