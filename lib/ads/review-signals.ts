/** A completed and fully attributed reporting window for one Ads entity. */
export interface ReviewEvidence {
  state: 'enabled' | 'paused' | 'archived' | null;
  complete: boolean;
  fresh: boolean;
  mature: boolean;
  cost: number | null;
  sales: number | null;
  purchases: number | null;
  clicks: number | null;
  supplySupportsAdditionalDemand: boolean | null;
  outOfBudgetDays: number | null;
}

export interface ReviewThresholds {
  minWasteSpend: number | null;
  minWasteClicks: number | null;
  targetAcos: number | null;
  minOutOfBudgetDays: number | null;
}

export type ReviewSignal = 'waste-review' | 'high-acos-review' | 'budget-review';

function nonnegative(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value >= 0;
}

/**
 * Classifies already-aggregated evidence at its original grain. Attribution
 * maturity and coverage are established by the source adapter, not inferred
 * from a timestamp on a single row. Unknown inputs cannot generate signals.
 */
export function reviewSignals(evidence: ReviewEvidence, thresholds: ReviewThresholds): ReviewSignal[] {
  if (evidence.state !== 'enabled' || !evidence.complete || !evidence.fresh || !evidence.mature) return [];
  const { cost, sales, purchases, clicks, supplySupportsAdditionalDemand, outOfBudgetDays } = evidence;
  const { minWasteSpend, minWasteClicks, targetAcos, minOutOfBudgetDays } = thresholds;
  const signals: ReviewSignal[] = [];
  if (nonnegative(sales) && nonnegative(purchases) && ((sales > 0 && purchases === 0) || (sales === 0 && purchases > 0))) return [];
  if (nonnegative(cost) && cost > 0 && purchases === 0 && sales === 0 && nonnegative(clicks) && Number.isInteger(clicks) &&
      nonnegative(minWasteSpend) && nonnegative(minWasteClicks) && Number.isInteger(minWasteClicks) &&
      cost >= minWasteSpend && clicks >= minWasteClicks) {
    signals.push('waste-review');
  }
  if (nonnegative(cost) && nonnegative(sales) && sales > 0 && nonnegative(targetAcos) && targetAcos > 0) {
    const ratio = cost / sales;
    if (ratio > targetAcos) signals.push('high-acos-review');
    if (ratio <= targetAcos && supplySupportsAdditionalDemand === true && nonnegative(outOfBudgetDays) &&
        Number.isInteger(outOfBudgetDays) && nonnegative(minOutOfBudgetDays) &&
        Number.isInteger(minOutOfBudgetDays) && minOutOfBudgetDays > 0 && outOfBudgetDays >= minOutOfBudgetDays) {
      signals.push('budget-review');
    }
  }
  return signals;
}
