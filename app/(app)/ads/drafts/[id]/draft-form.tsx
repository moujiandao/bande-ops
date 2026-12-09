'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import type { DraftDefaults } from '@/lib/ads/draft-defaults';
import type { CampaignDraft, Targeting } from '@/lib/ads/drafts';
import { draftName } from '@/lib/ads/naming';
import { saveDraft } from '../actions';

export function DraftForm({ draft, id, initialSku, initialTargeting, campaignTemplate, groupTemplate, defaults = null }: {
  draft: CampaignDraft | null; id: string; initialSku: string; initialTargeting: Targeting; campaignTemplate: string | null; groupTemplate: string | null; defaults?: DraftDefaults | null;
}) {
  const [state, action, pending] = useActionState(saveDraft, { error: null });
  const [sku, setSku] = useState(initialSku);
  const [budget, setBudget] = useState(String(draft ? (draft.daily_budget ?? '') : (defaults?.daily_budget ?? '')));
  const [bid, setBid] = useState(String(draft ? (draft.default_bid ?? '') : (defaults?.default_bid ?? '')));
  const [strategy, setStrategy] = useState(draft ? (draft.bidding_strategy ?? '') : (defaults?.bidding_strategy ?? ''));
  const [targets, setTargets] = useState(draft?.target_notes ?? '');
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [targeting, setTargeting] = useState<Targeting>(initialTargeting);
  const targetingRef = useRef<HTMLSelectElement>(null);
  const strategyRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (state.error) {
      if (targetingRef.current) targetingRef.current.value = targeting;
      if (strategyRef.current) strategyRef.current.value = strategy;
    }
  });
  const [campaign, setCampaign] = useState(draft?.campaign_name ?? draftName(campaignTemplate ?? '{sku} - {targeting}', initialSku, initialTargeting));
  const [group, setGroup] = useState(draft?.ad_group_name ?? draftName(groupTemplate ?? '{sku} - {targeting}', initialSku, initialTargeting));
  const input = 'rounded-md border border-border bg-panel px-3 py-2 text-sm text-foreground';
  const label = 'flex flex-col gap-1 text-sm font-medium';
  function changeTargeting(next: Targeting) {
    if (campaignTemplate && campaign === draftName(campaignTemplate ?? '{sku} - {targeting}', sku, targeting)) setCampaign(draftName(campaignTemplate ?? '{sku} - {targeting}', sku, next));
    if (groupTemplate && group === draftName(groupTemplate ?? '{sku} - {targeting}', sku, targeting)) setGroup(draftName(groupTemplate ?? '{sku} - {targeting}', sku, next));
    setTargeting(next);
  }
  function changeSku(next: string) {
    if (campaignTemplate && campaign === draftName(campaignTemplate ?? '{sku} - {targeting}', sku, targeting)) setCampaign(draftName(campaignTemplate ?? '{sku} - {targeting}', next, targeting));
    if (groupTemplate && group === draftName(groupTemplate ?? '{sku} - {targeting}', sku, targeting)) setGroup(draftName(groupTemplate ?? '{sku} - {targeting}', next, targeting));
    setSku(next);
  }
  return <form action={action} className="flex flex-col gap-4 rounded-panel border border-border bg-panel p-5">
    <input type="hidden" name="campaign_template" value={campaignTemplate ?? ""} /><input type="hidden" name="ad_group_template" value={groupTemplate ?? ""} />
    <input type="hidden" name="id" value={id} /><input type="hidden" name="version" value={draft?.version ?? 0} />
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    <label className={label}>SKU<input className={input} name="sku" required maxLength={200} value={sku} onChange={(event) => changeSku(event.target.value)} /></label>
    <label className={label}>Targeting<select ref={targetingRef} className={input} name="targeting" value={targeting} onChange={(event) => changeTargeting(event.target.value as Targeting)}><option value="automatic">Automatic</option><option value="manual">Manual</option></select></label>
    <label className={label}>Campaign name<input className={input} name="campaign_name" required maxLength={255} value={campaign} onChange={(event) => setCampaign(event.target.value)} /></label>
    <label className={label}>Ad group name<input className={input} name="ad_group_name" required maxLength={255} value={group} onChange={(event) => setGroup(event.target.value)} /></label>
    {(campaign.length > 255 || group.length > 255) && <p role="alert" className="text-sm text-red-700">Shorten the generated campaign or ad group name to 255 characters before saving.</p>}
    <label className={label}>Bidding strategy<select ref={strategyRef} className={input} name="bidding_strategy" value={strategy} onChange={(event) => setStrategy(event.target.value)}><option value="">Choose later</option><option value="dynamic-down-only">Dynamic bids, down only</option><option value="dynamic-up-and-down">Dynamic bids, up and down</option><option value="fixed">Fixed bids</option></select></label>
    <label className={label}>Keyword or product target notes<textarea className={input} name="target_notes" maxLength={5000} rows={3} value={targets} onChange={(event) => setTargets(event.target.value)} /></label>
    <label className={label}>Daily budget ($)<input className={input} name="daily_budget" type="number" min="0.01" max="1000000" step="0.01" value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
    <label className={label}>Default bid ($)<input className={input} name="default_bid" type="number" min="0.01" max="1000000" step="0.01" value={bid} onChange={(event) => setBid(event.target.value)} /></label>
    <label className={label}>Notes and evidence<textarea className={input} name="notes" maxLength={5000} rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
    {draft && <p className="text-xs text-muted">Last saved {new Date(draft.updated_at).toLocaleString('en-US')}.</p>}
    <button disabled={pending || campaign.length > 255 || group.length > 255} className="self-start rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground disabled:opacity-50" type="submit">{pending ? 'Saving…' : 'Save draft'}</button>
  </form>;
}
