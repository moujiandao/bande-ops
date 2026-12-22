import { resolveTargetBid, targetKey, type CurrentTarget, type TargetReview } from './target-review';
import { bidChoice, isUsTargetBid, type Choice } from './bid-choice';
export type Receipt = 'success' | 'failure' | 'unknown';

export function validateChoices(review: TargetReview, selected: Choice[]) {
  if (!Array.isArray(selected) || !selected.length || selected.length > 100) throw Error('Invalid batch');
  const ids = new Set<string>();
  return selected.map(input => {
    const row = review.rows.find(r => r.key === input.key);
    if (!row?.proposal || ids.has(row.targetId) ||
        review.rows.some(r => r.key !== row.key && r.targetId === row.targetId)) throw Error('Ambiguous');
    ids.add(row.targetId);
    const choice = bidChoice(row);
    if (input.before !== choice.before || input.after !== choice.after || input.inherited !== choice.inherited ||
        input.kind !== choice.kind || !isUsTargetBid(choice.after) ||
        resolveTargetBid(row, choice.after / 100).bid !== choice.after) throw Error('Stale bid');
    return choice;
  });
}

export function interpret(choice: Choice, receipt: Receipt, targets: CurrentTarget[], reconcile = false) {
  const matches = targets.filter(t => t.targetId === choice.key.split(':')[2]);
  const row = matches[0];
  const valid = matches.length === 1 && targetKey(row) === choice.key && row.kind === choice.kind && row.editable;
  const actual = valid ? row.bid : null;
  const applied = actual === choice.after && !row.inherited;
  const unchanged = actual === choice.before && row.inherited === choice.inherited;
  const status = reconcile && (applied || unchanged) ? 'reconciled'
    : receipt === 'success' && applied ? 'success' : receipt === 'failure' && unchanged ? 'failure' : 'unknown';
  return { ...choice, receipt, actual, status, inheritedNow: valid ? row.inherited : null };
}

// A missing index stays unknown. An unassignable or conflicting entry poisons the response.
export function indexedReceipts(body: unknown, resource: string, id: string, ids: string[]): Receipt[] {
  const result = (body as Record<string, Record<string, unknown>> | null)?.[resource];
  const seen = new Map<number, Receipt>();
  for (const state of ['success', 'error'] as const) {
    const entries = result?.[state];
    if (!Array.isArray(entries)) return ids.map(() => 'unknown');
    for (const entry of entries) {
      const index = entry?.index;
      if (!Number.isSafeInteger(index) || index < 0 || index >= ids.length || seen.has(index) ||
          (entry[id] !== undefined && entry[id] !== ids[index])) return ids.map(() => 'unknown');
      const ok = state === 'success' ? entry[id] === ids[index] && entry.errors === undefined
        : Array.isArray(entry.errors) && entry.errors.length && entry.errors.every((e: unknown) =>
          e && typeof e === 'object' && 'errorType' in e && typeof e.errorType === 'string' && e.errorType.trim());
      seen.set(index, ok ? state === 'success' ? 'success' : 'failure' : 'unknown');
    }
  }
  return ids.map((_, i) => seen.get(i) ?? 'unknown');
}
