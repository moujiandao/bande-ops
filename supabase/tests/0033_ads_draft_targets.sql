-- Run on isolated Supabase-compatible PostgreSQL after migration 0033.
\set ON_ERROR_STOP on
begin;
set local role authenticated;
insert into public.ads_campaign_drafts (id, sku, targeting, campaign_name, ad_group_name, targets)
values ('22222222-2222-4222-8222-222222222222','SKU','manual','Campaign','Group','[{"type":"phrase","value":"notes"}]');
do $$ begin
  begin update public.ads_campaign_drafts set targets='[null]' where id='22222222-2222-4222-8222-222222222222'; raise exception 'Null target accepted'; exception when check_violation then null; end;
  begin update public.ads_campaign_drafts set targeting='automatic' where id='22222222-2222-4222-8222-222222222222'; raise exception 'Automatic target accepted'; exception when check_violation then null; end;
  begin update public.ads_campaign_drafts set targets='[{"type":"asin","value":"bad"}]' where id='22222222-2222-4222-8222-222222222222'; raise exception 'Invalid ASIN accepted'; exception when check_violation then null; end;
end $$;
rollback;
