'use client';
import { useActionState, useState } from 'react';
import { saveSkuPreference } from './sku-actions';

export function SkuForm({ sku, excluded, reason }: { sku: string; excluded: boolean; reason: string }) {
  const [state, action, pending] = useActionState(saveSkuPreference, { error: null });
  const [value, setValue] = useState(reason);
  return <form action={action} className="flex min-w-48 flex-col gap-1 py-2">
    <input type="hidden" name="sku" value={sku} />
    <span>{excluded ? 'Intentionally unadvertised' : 'Eligible for review'}</span>
    <input className="rounded border border-border px-2 py-1" name="reason" maxLength={1000} placeholder="Reason for exclusion" value={value} onChange={event => setValue(event.target.value)} aria-label={`Exclusion reason for ${sku}`} />
    {state.error && <span role="alert" className="text-red-700">{state.error}</span>}
    <div className="flex gap-2"><button disabled={pending} className="underline" name="choice" value="exclude">Exclude</button><button disabled={pending} className="underline" name="choice" value="include">Include</button></div>
  </form>;
}
