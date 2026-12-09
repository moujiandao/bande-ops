import { validateDraftTemplate } from './naming';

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
  bidding_strategy: string | null;
  target_notes: string;
  version: number;
  updated_at: string;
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

export function parseDraft(form: FormData) {
  const targeting = field(form, 'targeting', 20);
  if (targeting !== 'automatic' && targeting !== 'manual') throw new Error('Invalid targeting.');
  const notes = form.get('notes');
  if (typeof notes !== 'string' || notes.length > 5000) throw new Error('Notes must be at most 5000 characters.');
  const strategy = form.get('bidding_strategy');
  if (strategy !== null && strategy !== '' && strategy !== 'dynamic-down-only' && strategy !== 'dynamic-up-and-down' && strategy !== 'fixed') throw new Error('Invalid bidding strategy.');
  const targetNotes = form.get('target_notes');
  if (targetNotes !== null && (typeof targetNotes !== 'string' || targetNotes.length > 5000)) throw new Error('Targets must be at most 5000 characters.');
  return {
    bidding_strategy: strategy || null,
    target_notes: targetNotes || '',
    campaign_template: template(form, 'campaign_template'),
    ad_group_template: template(form, 'ad_group_template'),
    sku: field(form, 'sku', 200),
    targeting,
    campaign_name: field(form, 'campaign_name', 255),
    ad_group_name: field(form, 'ad_group_name', 255),
    daily_budget: amount(form, 'daily_budget'),
    default_bid: amount(form, 'default_bid'),
    notes,
  };
}
