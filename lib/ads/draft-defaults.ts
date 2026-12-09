export type DraftDefaults = { bidding_strategy: string | null; daily_budget: number | null; default_bid: number | null };

function optionalAmount(form: FormData, field: string): number | null {
  const raw = form.get(field);
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !/^\d+(\.\d{1,2})?$/.test(raw.trim())) throw new Error('Amounts must have at most two decimal places.');
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) throw new Error('Amounts must be positive and at most 1,000,000.');
  return amount;
}
export function parseDraftDefaults(form: FormData): DraftDefaults {
  const strategy = form.get('bidding_strategy');
  if (strategy !== null && strategy !== '' && strategy !== 'dynamic-down-only' && strategy !== 'dynamic-up-and-down' && strategy !== 'fixed') throw new Error('Invalid bidding strategy.');
  return { bidding_strategy: strategy || null, daily_budget: optionalAmount(form, 'daily_budget'), default_bid: optionalAmount(form, 'default_bid') };
}
