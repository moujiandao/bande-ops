"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { lanes, type Card } from "@/lib/rnd/board";
import { changeCard } from "./actions";
import { missingCount, summaryIsStale } from '@/lib/rnd/summary';

const field = "min-w-0 rounded-md border border-border-strong bg-panel px-2 py-2 text-sm";
const button = "rounded-md border border-border-strong bg-panel px-2 py-1.5 text-xs font-medium hover:bg-panel-muted disabled:opacity-40";
const primary = "rounded-md bg-accent-strong px-3 py-2 text-sm font-medium text-accent-foreground";

function useCardChange() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function submit(
    event: FormEvent<HTMLFormElement>,
    card?: Card,
    neighbor?: Card,
    onSuccess?: () => void,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
    if (card) {
      data.set("id", card.id);
      data.set("updated_at", card.updated_at);
    }
    if (neighbor) data.set("neighbor", neighbor.id);
    setError(null);
    start(async () => {
      try {
        const message = await changeCard(data);
        if (!message) {
          form.reset();
          onSuccess?.();
        }
        setError(message);
      } catch {
        setError("Could not confirm the change. Reload to check before retrying.");
      }
    });
  }
  const feedback = (
    <>
      <span role="status" className="text-xs text-muted">{pending && "Saving…"}</span>
      {error && <p role="alert" className="text-sm">{error} <Link className="underline" href="/rnd">Reload board</Link></p>}
    </>
  );
  return { submit, pending, feedback };
}

function BoardCard({ card, previous, next }: { card: Card; previous?: Card; next?: Card }) {
  const [editingVersion, setEditingVersion] = useState<string | null>(null);
  const { submit, pending, feedback } = useCardChange();
  const archived = card.is_archived;
  return (
    <li className="min-w-0 rounded-lg border border-border bg-panel p-3 shadow-sm">
      <form aria-label={card.title} onSubmit={(event) => {
        const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        const target = editingVersion ? { ...card, updated_at: editingVersion } : card;
        const neighbor = action === "up" ? previous : action === "down" ? next : undefined;
        submit(event, target, neighbor, action === "rename" ? () => setEditingVersion(null) : undefined);
      }}>
        <fieldset disabled={pending} className="min-w-0 space-y-3">
          {editingVersion ? (
            <div className="flex flex-wrap gap-2">
              <input aria-label="Card title" className={field + " w-full"} name="title" defaultValue={card.title} required maxLength={200} />
              <button className={primary} name="operation" value="rename">Save</button>
              <button className={button} type="button" onClick={() => setEditingVersion(null)}>Cancel</button>
            </div>
          ) : (
            <>
              <div>
                <h3 className="text-sm font-semibold wrap-anywhere"><Link href={`/rnd/${card.id}`} className="hover:underline">{card.title}</Link></h3>
                {card.google_doc_id && <a className="mt-1 block text-xs underline" href={`https://docs.google.com/document/d/${card.google_doc_id}/edit`} target="_blank" rel="noopener noreferrer">Open Google Doc</a>}
                <p className="mt-1 text-xs text-muted">
                  Updated <time dateTime={card.updated_at}>{new Date(card.updated_at).toISOString().slice(0, 16).replace("T", " ")} UTC</time>
                </p>
                {card.summary && <div className="mt-2 space-y-1 text-xs">
                  <p className="line-clamp-2 wrap-anywhere">{card.summary.short_summary}</p>
                  <div className="flex flex-wrap gap-2 text-muted"><span>Missing {missingCount(card.summary)}</span>
                    {summaryIsStale(card.summary, card.content_updated_at ?? null) && <span>Stale</span>}</div>
                </div>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Link className={button} href={`/rnd/${card.id}`}>Open</Link>
                <button type="button" className={button} onClick={() => setEditingVersion(card.updated_at)}>Rename</button>
                {!archived && (
                  <>
                    <button className={button} name="operation" value="up" disabled={!previous} aria-label="Move up">↑</button>
                    <button className={button} name="operation" value="down" disabled={!next} aria-label="Move down">↓</button>
                    <button className={button + " ml-auto"} name="operation" value="archive">Archive</button>
                  </>
                )}
              </div>
              <div className="flex gap-1.5">
                <select name="destination" aria-label={archived ? "Restore to lane" : "Move to lane"}
                  defaultValue={archived ? card.swimlane : ""} className={field + " flex-1 text-xs"}>
                  {!archived && <option value="" disabled>Choose lane</option>}
                  {Object.entries(lanes).map(([id, label]) =>
                    (archived || id !== card.swimlane) && <option key={id} value={id}>{label}</option>
                  )}
                </select>
                <button className={button} name="operation" value={archived ? "restore" : "move"}>
                  {archived ? "Restore" : "Move"}
                </button>
              </div>
            </>
          )}
        </fieldset>
        {feedback}
      </form>
    </li>
  );
}

const grid = "grid gap-4 sm:grid-cols-2 xl:grid-cols-4";

export function Board({ cards }: { cards: Card[] }) {
  const { submit, pending, feedback } = useCardChange();
  const archived = cards.filter((card) => card.is_archived);
  return (
    <>
      <form onSubmit={(event) => submit(event)}>
        <fieldset disabled={pending} className="flex max-w-xl flex-wrap items-center gap-2">
          <input name="title" className={field + " flex-1 basis-48"} required maxLength={200}
            placeholder="New product idea" aria-label="New product idea title" />
          <button className={primary} name="operation" value="create">Add idea</button>
          {feedback}
        </fieldset>
      </form>
      <div className={grid}>
        {Object.entries(lanes).map(([id, label]) => {
          const active = cards.filter((card) => !card.is_archived && card.swimlane === id);
          return (
            <section key={id} className="min-w-0 rounded-panel bg-panel-muted p-3">
              <h2 className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold">
                {label}<span className="rounded-full bg-panel px-2 py-0.5 text-xs text-muted">{active.length}</span>
              </h2>
              {active.length === 0 && (
                <p className="rounded-lg border border-dashed border-border-strong p-4 text-center text-sm text-muted">
                  {id === "ideas" ? "Add an idea above to get started." : "Move a card here when it’s ready."}
                </p>
              )}
              <ol className="space-y-3">
                {active.map((card, i) => (
                  <BoardCard key={card.id} card={card} previous={active[i-1]} next={active[i+1]} />
                ))}
              </ol>
            </section>
          );
        })}
      </div>
      <details className="rounded-panel border border-border bg-panel-muted p-4">
        <summary className="cursor-pointer text-sm font-semibold">Archived ({archived.length})</summary>
        {!archived.length && <p className="mt-3 text-sm text-muted">Archived ideas will appear here.</p>}
        <ul className={grid + " mt-3"}>
          {archived.map((card) => <BoardCard key={card.id} card={card} />)}
        </ul>
      </details>
    </>
  );
}
