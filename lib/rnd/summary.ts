import { lanes, type Lane } from './board';

export const summaryRubric: Record<Lane, readonly { key: string; label: string }[]> = {
  ideas: [
    { key: 'target', label: 'Target product / niche' },
    { key: 'competitors', label: 'Competitor references (links or screenshots)' },
    { key: 'differentiation', label: 'Differentiation or improvement angle' },
    { key: 'demand', label: 'Rough demand signal' },
    { key: 'risks', label: 'Obvious risks or IP/compliance blockers' },
  ],
  supplier: [
    { key: 'supplier', label: 'Supplier name / contact' },
    { key: 'cost_moq', label: 'Unit cost + MOQ' },
    { key: 'landed', label: 'Freight / landed cost estimate' },
    { key: 'roi', label: 'Target retail price & rough ROI' },
    { key: 'quality', label: 'Sample / quality feedback (notes or photos)' },
  ],
  production: [
    { key: 'order', label: 'PO / order quantity' },
    { key: 'payment', label: 'Deposit / payment status' },
    { key: 'delivery', label: 'Estimated delivery date (EDD) + shipping method' },
    { key: 'packaging', label: 'Packaging / barcode / FNSKU readiness' },
    { key: 'issues', label: 'Open production issues' },
  ],
  launched: [
    { key: 'launch', label: 'Launch date' },
    { key: 'landed', label: 'Final landed unit cost' },
    { key: 'live_notes', label: 'Initial live notes / issues to watch' },
    { key: 'iteration', label: 'Next iteration ideas' },
  ],
};
export type ChecklistItem = { key: string; status: 'covered' | 'missing'; detail: string };
export type CardSummary = { short_summary: string; summary_markdown: string; checklist_json: ChecklistItem[]; model: string; source_updated_at: string; generated_at: string };

export function parseSummary(value: unknown, lane: Lane): Pick<CardSummary, 'short_summary' | 'summary_markdown' | 'checklist_json'> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Malformed summary.');
  const result = value as Record<string, unknown>;
  if (typeof result.short_summary !== 'string' || !result.short_summary.trim() || result.short_summary.length > 300 ||
      typeof result.summary_markdown !== 'string' || !result.summary_markdown.trim() || result.summary_markdown.length > 6000 ||
      !Array.isArray(result.checklist) || result.checklist.length !== summaryRubric[lane].length) throw new Error('Malformed summary.');
  const checklist_json = result.checklist.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Malformed summary.');
    const item = raw as Record<string, unknown>;
    if (item.key !== summaryRubric[lane][index].key || (item.status !== 'covered' && item.status !== 'missing') ||
        typeof item.detail !== 'string' || !item.detail.trim() || item.detail.length > 500) throw new Error('Malformed summary.');
    return { key: item.key, status: item.status, detail: item.detail } as ChecklistItem;
  });
  return { short_summary: result.short_summary.trim(), summary_markdown: result.summary_markdown.trim(), checklist_json };
}
export function missingCount(summary: Pick<CardSummary, 'checklist_json'>): number { return summary.checklist_json.filter(item => item.status === 'missing').length; }
export function summaryIsStale(summary: Pick<CardSummary, 'source_updated_at'>, contentVersion: string | null): boolean {
  if (!contentVersion) return false;
  function micros(value: string): number {
    const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:\d\d)$/.exec(value);
    if (!match) return NaN;
    return Date.parse(match[1] + match[3]) * 1000 + Number((match[2] ?? '').padEnd(6, '0'));
  }
  return micros(contentVersion) > micros(summary.source_updated_at);
}
export function validLane(value: unknown): value is Lane { return typeof value === 'string' && Object.hasOwn(lanes, value); }
