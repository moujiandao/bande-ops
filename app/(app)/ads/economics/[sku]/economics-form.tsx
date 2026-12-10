'use client';
import { useActionState, useState } from 'react';
import type { SkuEconomics } from '@/lib/ads/economics';
import { saveEconomics } from '../actions';

function dollars(cents: number | null) { return cents === null ? '' : (cents / 100).toFixed(2); }
export function EconomicsForm({ sku, initial, version }: { sku: string; initial: SkuEconomics; version: number }) {
  const [initialVersion] = useState(version);
  const [state, action, pending] = useActionState(saveEconomics, { error: null, saved: false, version: initialVersion });
  const [edited, setEdited] = useState(false);
  const [price, setPrice] = useState(dollars(initial.price_cents));
  const [landed, setLanded] = useState(dollars(initial.landed_cost_cents));
  const [fees, setFees] = useState(dollars(initial.amazon_fees_cents));
  const [other, setOther] = useState(dollars(initial.other_cost_cents));
  const input = 'rounded-md border border-border bg-panel px-3 py-2';
  return <form action={action} onSubmit={() => setEdited(false)} className="flex flex-col gap-3 rounded-panel border border-border bg-panel p-5">
    <input type="hidden" name="sku" value={sku} /><input type="hidden" name="version" value={state.version ?? initialVersion} />
    <p className="text-sm text-muted">Enter assumptions per sellable unit. Leave unknown amounts blank. Enter zero only when it is known.</p>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.saved && !edited && !pending && <p role="status" className="text-sm">Economics saved.</p>}
    <label className="flex flex-col gap-1 text-sm">Selling price ($)<input className={input} name="price" type="number" min="0.01" max="1000000" step="0.01" value={price} onChange={e => { setEdited(true); setPrice(e.target.value); }} /></label>
    <label className="flex flex-col gap-1 text-sm">Landed product cost ($)<input className={input} name="landed_cost" type="number" min="0" max="1000000" step="0.01" value={landed} onChange={e => { setEdited(true); setLanded(e.target.value); }} /></label>
    <label className="flex flex-col gap-1 text-sm">Amazon fees ($)<input className={input} name="amazon_fees" type="number" min="0" max="1000000" step="0.01" value={fees} onChange={e => { setEdited(true); setFees(e.target.value); }} /></label>
    <label className="flex flex-col gap-1 text-sm">Other variable costs ($)<input className={input} name="other_cost" type="number" min="0" max="1000000" step="0.01" value={other} onChange={e => { setEdited(true); setOther(e.target.value); }} /></label>
    <button disabled={pending} className="self-start rounded-md bg-accent px-4 py-2 text-sm text-accent-foreground disabled:opacity-50">{pending ? 'Saving…' : 'Save economics'}</button>
  </form>;
}
