'use client';
import { useActionState, useState } from 'react';
import { saveThresholds } from './threshold-actions';

type Thresholds = { min_waste_spend: number | null; min_waste_clicks: number | null; min_out_of_budget_days: number | null };
export function ThresholdForm({ initial }: { initial: Thresholds }) {
  const [state, action, pending] = useActionState(saveThresholds, { error: null, saved: false });
  const [edited, setEdited] = useState(false);
  const [spend, setSpend] = useState(String(initial.min_waste_spend ?? ''));
  const [clicks, setClicks] = useState(String(initial.min_waste_clicks ?? ''));
  const [days, setDays] = useState(String(initial.min_out_of_budget_days ?? ''));
  const input = 'rounded-md border border-border bg-panel px-3 py-2';
  return <form action={action} onSubmit={() => setEdited(false)} className="flex flex-col gap-3 rounded-panel border border-border bg-panel p-5">
    <h2 className="text-lg font-semibold">Review thresholds</h2>
    <p className="text-sm text-muted">These settings will apply when product-level Ads review becomes available. Current campaign flags continue to use the ACOS target on the Ads page. Waste review will require both minimum spend and clicks. Budget review will require out-of-budget days and the ACOS target. Leave fields blank until chosen.</p>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.saved && !edited && <p role="status" className="text-sm">Thresholds saved. They will apply when product-level Ads review becomes available.</p>}
    <label className="flex flex-col gap-1 text-sm">Minimum waste spend ($)<input className={input} name="min_waste_spend" type="number" min="0" max="1000000" step="0.01" value={spend} onChange={e => { setEdited(true); setSpend(e.target.value); }} /></label>
    <label className="flex flex-col gap-1 text-sm">Minimum waste clicks<input className={input} name="min_waste_clicks" type="number" min="0" max="1000000" step="1" value={clicks} onChange={e => { setEdited(true); setClicks(e.target.value); }} /></label>
    <label className="flex flex-col gap-1 text-sm">Minimum out-of-budget days<input className={input} name="min_out_of_budget_days" type="number" min="1" max="365" step="1" value={days} onChange={e => { setEdited(true); setDays(e.target.value); }} /></label>
    <button disabled={pending} className="self-start rounded-md bg-accent px-4 py-2 text-sm text-accent-foreground disabled:opacity-50">{pending ? 'Saving…' : 'Save thresholds'}</button>
  </form>;
}
