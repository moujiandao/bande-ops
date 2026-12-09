import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { DEFAULT_DRAFT_TEMPLATE } from '@/lib/ads/naming';
import { PreferencesForm } from './preferences-form';
import { DefaultForm } from './default-form';
import { ThresholdForm } from './threshold-form';

export default async function PreferencesPage() {
  const db = await createClient();
  const result = await db.from('ads_draft_preferences').select('campaign_template, ad_group_template').eq('marketplace_id', DEFAULT_MARKETPLACE.id).maybeSingle();
  if (result.error) throw new Error('Could not load Ads preferences.');
  const thresholds = await db.from('ads_review_thresholds').select('min_waste_spend, min_waste_clicks, min_out_of_budget_days').eq('marketplace_id', DEFAULT_MARKETPLACE.id).maybeSingle();
  if (thresholds.error) throw new Error('Could not load Ads review thresholds.');
  const defaults = await db.from('ads_draft_defaults').select('bidding_strategy, daily_budget, default_bid').eq('marketplace_id', DEFAULT_MARKETPLACE.id).maybeSingle();
  if (defaults.error) throw new Error('Could not load draft defaults.');
  return <div className="mx-auto flex max-w-2xl flex-col gap-5">
    <Link href="/ads" className="text-sm text-muted underline">Back to Ads</Link>
    <h1 className="text-2xl font-semibold">Ads preferences</h1>
    <h2 className="text-lg font-semibold">Campaign naming</h2>
    <PreferencesForm campaign={result.data?.campaign_template ?? DEFAULT_DRAFT_TEMPLATE} group={result.data?.ad_group_template ?? DEFAULT_DRAFT_TEMPLATE} />
    <DefaultForm initial={defaults.data ?? { bidding_strategy: null, daily_budget: null, default_bid: null }} />
    <ThresholdForm initial={thresholds.data ?? { min_waste_spend: null, min_waste_clicks: null, min_out_of_budget_days: null }} />
  </div>;
}
