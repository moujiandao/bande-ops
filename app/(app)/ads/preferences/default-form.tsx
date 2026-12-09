'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import type { DraftDefaults } from '@/lib/ads/draft-defaults';
import { saveDraftDefaults } from './default-actions';

export function DefaultForm({ initial }: { initial: DraftDefaults }) {
  const [state, action, pending] = useActionState(saveDraftDefaults, { error: null, saved: false });
  const [edited, setEdited] = useState(false);
  const [strategy, setStrategy] = useState(initial.bidding_strategy ?? '');
  const strategyRef = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (strategyRef.current) strategyRef.current.value = strategy; });
  const [budget, setBudget] = useState(String(initial.daily_budget ?? ''));
  const [bid, setBid] = useState(String(initial.default_bid ?? ''));
  const input = 'rounded-md border border-border bg-panel px-3 py-2';
  return <form action={action} onSubmit={() => setEdited(false)} className="flex flex-col gap-3 rounded-panel border border-border bg-panel p-5">
    <h2 className="text-lg font-semibold">New draft defaults</h2>
    <p className="text-sm text-muted">These values prefill new drafts. Review and edit them for each campaign.</p>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.saved && !edited && <p role="status" className="text-sm">Draft defaults saved.</p>}
    <label className="flex flex-col gap-1 text-sm">Default bidding strategy<select ref={strategyRef} className={input} name="bidding_strategy" value={strategy} onChange={e => { setEdited(true); setStrategy(e.target.value); }}><option value="">Choose later</option><option value="dynamic-down-only">Dynamic bids, down only</option><option value="dynamic-up-and-down">Dynamic bids, up and down</option><option value="fixed">Fixed bids</option></select></label>
    <label className="flex flex-col gap-1 text-sm">Default daily budget ($)<input className={input} name="daily_budget" type="number" min="0.01" max="1000000" step="0.01" value={budget} onChange={e => { setEdited(true); setBudget(e.target.value); }} /></label>
    <label className="flex flex-col gap-1 text-sm">Default bid ($)<input className={input} name="default_bid" type="number" min="0.01" max="1000000" step="0.01" value={bid} onChange={e => { setEdited(true); setBid(e.target.value); }} /></label>
    <button disabled={pending} className="self-start rounded-md bg-accent px-4 py-2 text-sm text-accent-foreground disabled:opacity-50">{pending ? 'Saving…' : 'Save draft defaults'}</button>
  </form>;
}
