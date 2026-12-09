import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import type { CampaignDraft } from '@/lib/ads/drafts';
import { DraftForm } from './draft-form';
import { DEFAULT_DRAFT_TEMPLATE } from '@/lib/ads/naming';

export default async function DraftPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sku?: string; targeting?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const isNew = id === 'new';
  const db = await createClient();
  let draft: CampaignDraft | null = null;
  if (!isNew) {
    const result = await db.from('ads_campaign_drafts').select('*')
      .eq('marketplace_id', DEFAULT_MARKETPLACE.id).eq('id', id).maybeSingle();
    if (result.error) throw new Error('Could not load campaign draft.');
    if (!result.data) notFound();
    draft = result.data as CampaignDraft;
  }
  const preferences = await db.from('ads_draft_preferences').select('campaign_template, ad_group_template').eq('marketplace_id', DEFAULT_MARKETPLACE.id).maybeSingle();
  if (preferences.error && isNew) throw new Error('Could not load campaign naming preferences.');
  const defaults = isNew ? await db.from('ads_draft_defaults').select('bidding_strategy, daily_budget, default_bid').eq('marketplace_id', DEFAULT_MARKETPLACE.id).maybeSingle() : null;
  if (defaults?.error) throw new Error('Could not load draft defaults.');
  const sku = draft?.sku ?? (typeof query.sku === 'string' ? query.sku.slice(0, 200) : '');
  const targeting = draft?.targeting ?? (query.targeting === 'manual' ? 'manual' : 'automatic');
  return <div className="mx-auto flex max-w-2xl flex-col gap-5">
    <Link href="/ads" className="text-sm text-muted underline">Back to Ads</Link>
    <header><h1 className="text-2xl font-semibold">{isNew ? 'New campaign draft' : 'Campaign draft'}</h1>
      <p className="mt-1 text-sm text-muted">Save your setup for review. This draft does not create an Amazon campaign.</p></header>
    <DraftForm draft={draft} id={draft?.id ?? randomUUID()} initialSku={sku} initialTargeting={targeting} defaults={defaults?.data ?? null} campaignTemplate={draft ? draft.campaign_template : (preferences.data?.campaign_template ?? DEFAULT_DRAFT_TEMPLATE)} groupTemplate={draft ? draft.ad_group_template : (preferences.data?.ad_group_template ?? DEFAULT_DRAFT_TEMPLATE)} />
  </div>;
}
