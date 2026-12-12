import { MAX_DRAFT_DESCRIPTOR_LENGTH, needsDraftDescriptor, validateDraftTemplate } from './naming';

export type DraftTarget = { type: 'broad' | 'phrase' | 'exact' | 'asin'; value: string };

export type Targeting = 'automatic' | 'manual';

export interface CampaignDraft {
  id: string;
  marketplace_id: string;
  sku: string;
  targeting: Targeting;
  campaign_name: string;
  ad_group_name: string;
  daily_budget: number | null;
  default_bid: number | null;
  notes: string;
  evidence_start: string | null;
  evidence_end: string | null;
  bidding_strategy: string | null;
  target_notes: string;
  targets: DraftTarget[];
  version: number;
  updated_at: string;
  name_descriptor: string | null;
  campaign_template: string | null;
  ad_group_template: string | null;
}

function field(form: FormData, name: string, max: number): string {
  const value = form.get(name);
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`${name} is required and must be at most ${max} characters.`);
  }
  return value.trim();
}

function amount(form: FormData, name: string): number | null {
  const raw = form.get(name);
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !/^\d+(\.\d{1,2})?$/.test(raw.trim())) {
    throw new Error(`${name} must be a positive amount with at most two decimal places.`);
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || value > 1000000) {
    throw new Error(`${name} must be positive and no greater than 1,000,000.`);
  }
  return value;
}

function template(form: FormData, name: string): string | null {
  const value = form.get(name);
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error('Invalid template.');
  return validateDraftTemplate(value);
}

function parseTargets(form: FormData, targeting: string): DraftTarget[] {
  const raw = form.get('targets');
  if (raw === null || raw === '') return [];
  if (typeof raw !== 'string' || raw.length > 15000) throw new Error('Invalid targets.');
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('Invalid targets.'); }
  if (!Array.isArray(parsed) || parsed.length > 50) throw new Error('A draft can contain up to 50 targets.');
  if (targeting !== 'manual' && parsed.length > 0) throw new Error('Remove manual targets or select manual targeting.');
  const seen = new Set<string>();
  return parsed.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid target.');
    const { type, value } = item as Record<string, unknown>;
    if ((type !== 'broad' && type !== 'phrase' && type !== 'exact' && type !== 'asin') || typeof value !== 'string') throw new Error('Invalid target.');
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 200 || (type === 'asin' && !/^[a-z0-9]{10}$/i.test(trimmed))) throw new Error('Enter a keyword or a 10-character ASIN.');
    const normalized = type === 'asin' ? trimmed.toUpperCase() : trimmed;
    const key = `${type}:${normalized.toLowerCase()}`;
    if (seen.has(key)) throw new Error('Remove duplicate targets.');
    seen.add(key);
    return { type, value: normalized };
  });
}

export function parseDraft(form: FormData) {
  const targeting = field(form, 'targeting', 20);
  if (targeting !== 'automatic' && targeting !== 'manual') throw new Error('Invalid targeting.');
  const notes = form.get('notes');
  if (typeof notes !== 'string' || notes.length > 5000) throw new Error('Notes must be at most 5000 characters.');
  const strategy = form.get('bidding_strategy');
  if (strategy !== null && strategy !== '' && strategy !== 'dynamic-down-only' && strategy !== 'dynamic-up-and-down' && strategy !== 'fixed') throw new Error('Invalid bidding strategy.');
  const targetNotes = form.get('target_notes');
  if (targetNotes !== null && (typeof targetNotes !== 'string' || targetNotes.length > 5000)) throw new Error('Targets must be at most 5000 characters.');
  const dates = ['evidence_start', 'evidence_end'].map((name) => {
    const value = form.get(name);
    if (value === null || value === '') return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Enter valid evidence dates.');
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || value.startsWith('0000')) throw new Error('Enter valid evidence dates.');
    return value;
  });
  const [evidenceStart, evidenceEnd] = dates;
  if (Boolean(evidenceStart) !== Boolean(evidenceEnd) || (evidenceStart && evidenceEnd && evidenceStart > evidenceEnd)) throw new Error('Enter an evidence start and end date in order.');
  const campaignTemplate = template(form, 'campaign_template');
  const groupTemplate = template(form, 'ad_group_template');
  let descriptor = null;
  if (needsDraftDescriptor(campaignTemplate, groupTemplate)) {
    const value = form.get('name_descriptor');
    if (typeof value !== 'string' || !value.trim() || value.trim().length > MAX_DRAFT_DESCRIPTOR_LENGTH || /[\r\n\u0085\u2028\u2029]/.test(value)) {
      throw new Error(`Enter a name descriptor of 1 to ${MAX_DRAFT_DESCRIPTOR_LENGTH} characters on one line.`);
    }
    descriptor = value.trim();
  }
  return {
    evidence_start: evidenceStart,
    evidence_end: evidenceEnd,
    targets: parseTargets(form, targeting),
    bidding_strategy: strategy || null,
    target_notes: targetNotes || '',
    name_descriptor: descriptor,
    campaign_template: campaignTemplate,
    ad_group_template: groupTemplate,
    sku: field(form, 'sku', 200),
    targeting,
    campaign_name: field(form, 'campaign_name', 255),
    ad_group_name: field(form, 'ad_group_name', 255),
    daily_budget: amount(form, 'daily_budget'),
    default_bid: amount(form, 'default_bid'),
    notes,
  };
}
