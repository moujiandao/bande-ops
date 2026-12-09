import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { DEFAULT_DRAFT_TEMPLATE } from '@/lib/ads/naming';
import { PreferencesForm } from './preferences-form';

export default async function PreferencesPage() {
  const db = await createClient();
  const result = await db.from('ads_draft_preferences').select('campaign_template, ad_group_template').eq('marketplace_id', DEFAULT_MARKETPLACE.id).maybeSingle();
  if (result.error) throw new Error('Could not load Ads preferences.');
  return <div className="mx-auto flex max-w-2xl flex-col gap-5">
    <Link href="/ads" className="text-sm text-muted underline">Back to Ads</Link>
    <h1 className="text-2xl font-semibold">Campaign naming</h1>
    <PreferencesForm campaign={result.data?.campaign_template ?? DEFAULT_DRAFT_TEMPLATE} group={result.data?.ad_group_template ?? DEFAULT_DRAFT_TEMPLATE} />
  </div>;
}
