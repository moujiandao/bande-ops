'use client';

import { useState } from 'react';
import type { Lane } from '@/lib/rnd/board';
import { missingCount, summaryIsStale, summaryRubric, type CardSummary } from '@/lib/rnd/summary';
import { summarizeCard } from './summary-actions';

export function SummaryPanel({ cardId, lane, initial, version, dirty, editorBusy, linked }: {
  cardId: string; lane: Lane; initial: CardSummary | null; version: string | null; dirty: boolean; editorBusy: boolean; linked: boolean;
}) {
  const [summary, setSummary] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function summarize() {
    if (busy || dirty || editorBusy || linked) return;
    setBusy(true);
    setError('');
    try {
      const result = await summarizeCard(cardId);
      if (result.error) setError(result.error);
      else if (result.summary) setSummary(result.summary);
      else setError('Could not confirm the summary. Reload to check.');
    } catch { setError('Could not confirm the summary. Previous summaries are unchanged.'); }
    finally { setBusy(false); }
  }
  return <section aria-label="Card summary" className="rounded-lg border border-border bg-panel p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">Stage briefing</h2>
      <button className="rounded bg-accent-strong px-4 py-2 text-sm font-medium text-accent-foreground disabled:opacity-50"
        disabled={busy || dirty || editorBusy || !version || linked} onClick={() => void summarize()}>
        {busy ? 'Summarizing…' : 'Summarize'}
      </button>
    </div>
    {linked && <p className="text-sm text-muted">Linked Google Docs cannot be summarized yet.</p>}
    {!linked && !version && <p className="text-sm text-muted">Save card details before summarizing.</p>}
    {dirty && <p className="text-sm text-muted">Save your changes before summarizing. Only saved details are used.</p>}
    {error && <p role="alert" className="text-sm">{error}</p>}
    {summary ? <>
      <div className="flex flex-wrap gap-2 text-xs text-muted"><span>Missing {missingCount(summary)}</span>
        {summaryIsStale(summary, version) && <span>Stale, saved details changed</span>}</div>
      <p className="text-sm font-medium">{summary.short_summary}</p>
      <p className="whitespace-pre-wrap text-sm">{summary.summary_markdown}</p>
      <ul className="space-y-2 text-sm">{summaryRubric[lane].map((item, index) => {
        const finding = summary.checklist_json[index];
        return <li key={item.key}><strong>{item.label}:</strong> {finding?.key === item.key ? `${finding.status} - ${finding.detail}` : 'Summary needs regeneration.'}</li>;
      })}</ul>
    </> : <p className="text-sm text-muted">No briefing yet for this stage.</p>}
  </section>;
}
