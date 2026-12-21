'use client';

import { useState } from 'react';
import type { TargetReview } from '@/lib/ads/target-review';
import { loadTargets } from './action';

type Row = TargetReview['rows'][number];
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });
const money = (cents: number | null) => cents === null ? 'Unknown' : usd.format(cents / 100);
const button = 'rounded-md border border-border bg-panel px-3 py-2 text-sm font-medium hover:bg-panel-muted disabled:opacity-50';

function Identity({ row }: { row: Row }) {
  return <>
    <td>{row.campaign}<div className="text-xs text-muted">{row.campaignId}</div></td>
    <td>{row.group}<div className="text-xs text-muted">{row.adGroupId}</div></td>
    <td>{row.name}<div className="text-xs text-muted">{row.kind} · {row.targetId}</div></td>
  </>;
}

function ReviewTable({ rows, toggle, selected }: {
  rows: Row[]; toggle?: (key: string) => void; selected: Set<string>;
}) {
  const columns = ['Campaign', 'Ad group', 'Target'];
  if (toggle) columns.push('Reported dates', 'Spend', 'Clicks', '7-day sales', 'ACoS');
  columns.push('Current bid', 'Preview bid');
  return <div className="overflow-x-auto rounded-lg border border-border bg-panel">
    <table aria-label={toggle ? 'Target performance' : 'Selected bids'}
      className="w-full text-left text-sm tabular-nums [&_td]:px-3 [&_td]:py-3 [&_th]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2">
      <thead className="bg-panel-muted text-xs text-muted"><tr>
        {toggle && <th>Select</th>}{columns.map(column => <th key={column}>{column}</th>)}
      </tr></thead>
      <tbody className="divide-y divide-border">{rows.map(row => <tr key={row.key}>
        {toggle && <td><input type="checkbox" aria-label={'Preview ' + row.name + ' ' + row.key}
          disabled={!row.proposal} checked={selected.has(row.key)} onChange={() => toggle(row.key)} /></td>}
        <Identity row={row} />
        {toggle && <>
          <td className="min-w-40 text-xs">{row.dates || 'Unknown'}</td>
          <td>{money(row.costCents)}</td><td>{row.clicks ?? 'Unknown'}</td><td>{money(row.salesCents)}</td>
          <td>{row.acos === null ? 'Unknown' : percent.format(row.acos)}</td>
        </>}
        <td>{money(row.bid)}{row.inherited && <div className="text-xs text-muted">Ad group default</div>}</td>
        <td>{row.proposal ? <strong>{money(row.proposal.next)} ({row.proposal.change > 0 ? '+' : ''}{row.proposal.change}%)</strong>
          : <span className="text-muted">{row.status ?? 'No proposal'}</span>}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function TargetTable() {
  const [review, setReview] = useState<TargetReview | null>();
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState(new Set<string>());
  const preview = review?.rows.filter(row => selected.has(row.key)) ?? [];

  async function load(extended: boolean) {
    setPending(true);
    setSelected(new Set());
    setReview(undefined);
    try {
      setReview(await loadTargets(extended));
    } catch {
      setReview(null);
    } finally {
      setPending(false);
    }
  }

  function toggle(key: string) {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
  }

  return <div className="space-y-4 text-sm">
    <div className="flex flex-wrap items-center gap-3">
      <button className={button} disabled={pending} onClick={() => load(false)}>
        {pending ? 'Loading…' : review ? 'Reload three months' : 'Load targets'}
      </button>
      {review?.earlier && review.start !== review.earlier &&
        <button className={button} onClick={() => load(true)}>Include history from {review.earlier}</button>}
      <span className="text-muted">{review?.earlier && review.start === review.earlier
        ? 'Earlier reported history through the three-day cutoff, Pacific time.'
        : 'Three calendar months ending three days ago, Pacific time.'}</span>
    </div>
    {review === null && <p role="alert">Target review unavailable. Check the Ads profile, current lists and configured completed reports.</p>}
    {review && <>
      <section className="space-y-1 rounded-lg border border-border bg-panel p-4">
        <p>Requested {review.start} to {review.end} · Current bids checked {new Date(review.observedAt).toLocaleString('en-US')}</p>
        <p>Reported dates · {review.covered || 'None'}</p>
        <p>Coverage gaps · {review.gaps || 'None'}</p>
        {review.periods.some(period => period.provisional) &&
          <p className="font-medium">Provisional sales and ACoS. At least one report was generated before its seven-day attribution window closed.</p>}
        <details><summary className="cursor-pointer text-muted">Report periods and generation times</summary>
          {review.periods.map(period => <p key={period.from}>{period.from} to {period.to} · Generated {period.generatedAt} · {period.provisional ? 'Provisional' : 'Mature'}</p>)}
        </details>
      </section>
      <p className="text-muted">Totals use only each target’s reported dates. With more than 8 clicks and positive sales, ACoS of 60% or more reduces the preview bid by 35%. Below 30% increases it by 20%.</p>
      {!!preview.length && <section className="space-y-2">
        <h2 className="text-lg font-semibold">Bid preview ({preview.length})</h2>
        <button className="underline" onClick={() => setSelected(new Set())}>Clear selection</button>
        <ReviewTable rows={preview} selected={selected} />
      </section>}
      {review.rows.length ? <ReviewTable rows={review.rows} selected={selected} toggle={toggle} />
        : <p role="status">No targets available for this period.</p>}
    </>}
  </div>;
}
