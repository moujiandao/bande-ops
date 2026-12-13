'use client';

import { useState } from 'react';
import { searchTermSourceLabels, type SearchTermCandidate, type SearchTermObservations } from '@/lib/ads/search-term-observations';
import { readProductSearchTerms } from './search-term-action';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const messages = {
  unavailable: 'Search terms are unavailable. Check product coverage and try again.',
  missing: 'No captured search terms are available for this product’s enabled ad groups.',
  stale: 'Captured search terms are outside the 65-day lookback.',
};

export function SearchTermEvidence({ sku, add, canAdd }: {
  sku: string;
  add?: (candidate: SearchTermCandidate) => void;
  canAdd?: (candidate: SearchTermCandidate) => boolean;
}) {
  const [result, setResult] = useState<SearchTermObservations | null>(null);
  const [pending, setPending] = useState(false);

  async function load() {
    setPending(true);
    setResult(null);
    try {
      setResult(await readProductSearchTerms(sku));
    } catch {
      setResult({ state: 'unavailable' });
    } finally {
      setPending(false);
    }
  }

  return <section aria-label="Observed Amazon search terms" className="space-y-2 [overflow-wrap:anywhere]">
    <button type="button" onClick={load} disabled={pending || !sku.trim()} className="underline disabled:opacity-50">
      {pending ? 'Loading search terms…' : 'Review observed search terms'}
    </button>
    {result && result.state !== 'ready' && <p role="status" className="text-xs text-muted">{messages[result.state]}</p>}
    {result?.state === 'ready' && <>
      <p role="status" className="text-xs text-muted">
        Observations are at ad-group scope. An ad group can advertise multiple products.
        {result.candidates.some(candidate => candidate.performance)
          ? ' Within each ad group and date range, verified terms are ranked by purchases, attributed sales, then lower spend.'
          : ' Use these terms for exploration. Per-term performance is unavailable.'}
      </p>
      {result.truncated && <p className="text-xs text-muted">Showing the first {result.candidates.length} matching terms.</p>}
      <ul className="max-h-72 space-y-2 overflow-y-auto rounded-md border border-border p-2">
        {result.candidates.map(candidate => <li key={JSON.stringify([candidate.adGroupId, candidate.target.type, candidate.target.value])}>
          <p>{candidate.target.value} · {candidate.target.type === 'asin' ? 'Product ASIN' : 'Exact keyword'}</p>
          <p className="text-xs text-muted">
            {searchTermSourceLabels[candidate.source]} · Ad group {candidate.adGroupId} · {candidate.startDate} to {candidate.endDate} · {candidate.capturedRows} of {candidate.totalRows} source rows captured
          </p>
          {candidate.performance && <p className="text-xs text-muted" aria-label="Verified search term performance">
            {candidate.performance.purchases} {candidate.performance.purchases === 1 ? 'purchase' : 'purchases'} · {usd.format(candidate.performance.salesCents / 100)} attributed sales · {usd.format(candidate.performance.spendCents / 100)} spend · 7-day click
          </p>}
          {add && <button type="button" onClick={() => add(candidate)}
            disabled={canAdd && !canAdd(candidate)} className="text-xs underline disabled:opacity-50">
            Add {candidate.target.value} to draft
          </button>}
        </li>)}
      </ul>
    </>}
  </section>;
}
