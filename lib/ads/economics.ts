export interface SkuEconomics {
  price_cents: number | null;
  landed_cost_cents: number | null;
  amazon_fees_cents: number | null;
  other_cost_cents: number | null;
}

function cents(form: FormData, name: string, positive: boolean): number | null {
  const raw = form.get(name);
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !/^\d+(\.\d{1,2})?$/.test(raw.trim())) throw new Error('Enter amounts with at most two decimal places.');
  const [dollars, fraction = ''] = raw.trim().split('.');
  const value = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(value) || value > 100000000 || (positive && value === 0)) throw new Error('Check the amount ranges.');
  return value;
}
export function parseSkuEconomics(form: FormData): SkuEconomics {
  return { price_cents: cents(form, 'price', true), landed_cost_cents: cents(form, 'landed_cost', false), amazon_fees_cents: cents(form, 'amazon_fees', false), other_cost_cents: cents(form, 'other_cost', false) };
}
export function breakEvenAcos(economics: SkuEconomics): number | null {
  const { price_cents: price, landed_cost_cents: landed, amazon_fees_cents: fees, other_cost_cents: other } = economics;
  if ([price, landed, fees, other].some(value => value === null || !Number.isSafeInteger(value) || value < 0) || price === 0) return null;
  return (price! - landed! - fees! - other!) / price!;
}
