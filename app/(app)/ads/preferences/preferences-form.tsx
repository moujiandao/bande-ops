'use client';
import { useActionState, useState } from 'react';
import { savePreferences } from './actions';

export function PreferencesForm({ campaign, group }: { campaign: string; group: string }) {
  const [state, action, pending] = useActionState(savePreferences, { error: null, saved: false });
  const [campaignValue, setCampaign] = useState(campaign);
  const [groupValue, setGroup] = useState(group);
  return <form action={action} className="flex flex-col gap-3 rounded-panel border border-border bg-panel p-5">
    <p className="text-sm text-muted">Use {'{sku}'} and {'{targeting}'} in each template. Add {'{descriptor}'} to enter a short label on each draft. Existing drafts keep their saved names.</p>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.saved && <p role="status" className="text-sm">Preferences saved.</p>}
    <label className="flex flex-col gap-1 text-sm">Campaign template<input className="rounded-md border border-border bg-panel px-3 py-2" name="campaign_template" maxLength={255} required value={campaignValue} onChange={e => setCampaign(e.target.value)} /></label>
    <label className="flex flex-col gap-1 text-sm">Ad group template<input className="rounded-md border border-border bg-panel px-3 py-2" name="ad_group_template" maxLength={255} required value={groupValue} onChange={e => setGroup(e.target.value)} /></label>
    <button disabled={pending} className="self-start rounded-md bg-accent px-4 py-2 text-sm text-accent-foreground disabled:opacity-50">{pending ? 'Saving…' : 'Save preferences'}</button>
  </form>;
}
