function optionalNumber(form: FormData, field: string, max: number, integer: boolean, minimum: number): number | null {
  const raw = form.get(field);
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !/^\d+(\.\d{1,2})?$/.test(raw.trim())) throw new Error('Enter valid non-negative thresholds.');
  const value = Number(raw);
  if (!Number.isFinite(value) || value < minimum || value > max || (integer && !Number.isInteger(value))) throw new Error('Check the threshold ranges.');
  return value;
}

export function parseThresholds(form: FormData) {
  return {
    min_waste_spend: optionalNumber(form, 'min_waste_spend', 1000000, false, 0),
    min_waste_clicks: optionalNumber(form, 'min_waste_clicks', 1000000, true, 0),
    min_out_of_budget_days: optionalNumber(form, 'min_out_of_budget_days', 365, true, 1),
  };
}
