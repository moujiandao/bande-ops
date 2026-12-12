'use client';

import { useState } from 'react';
import type { DraftTargetEvidence } from '@/lib/ads/draft-target-evidence';
import { readTargetEvidence } from './target-evidence-action';

export function TargetEvidence({ sku }: { sku: string }) {
  const [evidence, setEvidence] = useState<DraftTargetEvidence | null>(null);
  const [pending, setPending] = useState(false);

  async function load() {
    setPending(true);
    setEvidence(null);
    try {
      setEvidence(await readTargetEvidence(sku));
    } catch {
      setEvidence({ state: 'unavailable' });
    } finally {
      setPending(false);
    }
  }

  return <section aria-label="Existing Amazon targeting" className="space-y-2 [overflow-wrap:anywhere]">
    <button type="button" disabled={!sku.trim() || pending} onClick={load} className="underline disabled:opacity-50">
      {pending ? 'Checking existing targets…' : 'Check existing targets and negatives'}
    </button>
    {evidence?.state === 'unavailable' && <p role="status" className="text-muted">
      Existing targets and negatives are unavailable. Refresh product coverage and try again.
    </p>}
    {evidence?.state === 'no-enabled-ads' && <p role="status" className="text-muted">
      No enabled product ads were found for this SKU in the current coverage snapshot.
    </p>}
    {evidence?.state === 'ready' && <div className="space-y-2">
      <p role="status" className="text-xs text-muted">
        Coverage at <time dateTime={evidence.coverageAt}>
          {new Date(evidence.coverageAt).toLocaleString('en-US')}
        </time> identified the enabled campaigns and ad groups. Targets checked at <time dateTime={evidence.observedAt}>
          {new Date(evidence.observedAt).toLocaleString('en-US')}
        </time>. Targets may be shared with other products.
      </p>
      {evidence.total > evidence.targets.length && <p className="text-xs text-muted">
        Showing {evidence.targets.length} of {evidence.total} records.
      </p>}
      {!evidence.total && <p className="text-muted">No enabled or paused targeting records in these campaigns and ad groups.</p>}
      {!!evidence.total && <ul className="max-h-72 space-y-2 overflow-y-auto rounded-md border border-border p-2">
        {evidence.targets.map(target => <li key={target.id} className="break-words">
          <p>{target.kind} · {target.value}</p>
          <p className="text-xs text-muted">{[target.detail, target.state, `Campaign ${target.campaignId}`,
            target.adGroupId ? `Ad group ${target.adGroupId}` : 'Campaign-level'].filter(Boolean).join(' · ')}</p>
        </li>)}
      </ul>}
    </div>}
  </section>;
}
