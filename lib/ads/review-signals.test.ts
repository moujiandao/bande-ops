import { describe, expect, it } from 'vitest';
import { reviewSignals, type ReviewEvidence, type ReviewThresholds } from './review-signals';

const evidence: ReviewEvidence = { state: 'enabled', complete: true, fresh: true, mature: true, cost: 20, sales: 0, purchases: 0, clicks: 12, supplySupportsAdditionalDemand: true, outOfBudgetDays: 3 };
const thresholds: ReviewThresholds = { minWasteSpend: 15, minWasteClicks: 12, targetAcos: 0.3, minOutOfBudgetDays: 2 };

describe('Ads review signals', () => {
  it('flags mature zero-purchase spend only at both configured thresholds', () => {
    expect(reviewSignals(evidence, thresholds)).toEqual(['waste-review']);
    expect(reviewSignals({ ...evidence, clicks: 11 }, thresholds)).toEqual([]);
    expect(reviewSignals(evidence, { ...thresholds, minWasteSpend: null })).toEqual([]);
    expect(reviewSignals({ ...evidence, purchases: null }, thresholds)).toEqual([]);
    expect(reviewSignals({ ...evidence, sales: 100 }, thresholds)).toEqual([]);
    expect(reviewSignals({ ...evidence, clicks: 12.5 }, thresholds)).toEqual([]);
  });
  it('suppresses every signal when data is incomplete, stale, provisional, or disabled', () => {
    for (const change of [{ complete: false }, { fresh: false }, { mature: false }, { state: 'paused' as const }]) {
      expect(reviewSignals({ ...evidence, ...change }, thresholds)).toEqual([]);
    }
  });
  it('requires efficient sales, known stock and repeated budget exhaustion before suggesting a review', () => {
    const efficient = { ...evidence, sales: 100, purchases: 2 };
    expect(reviewSignals(efficient, thresholds)).toEqual(['budget-review']);
    expect(reviewSignals({ ...efficient, supplySupportsAdditionalDemand: null }, thresholds)).toEqual([]);
    expect(reviewSignals({ ...efficient, outOfBudgetDays: 1 }, thresholds)).toEqual([]);
    expect(reviewSignals({ ...efficient, cost: 40 }, thresholds)).toEqual(['high-acos-review']);
    expect(reviewSignals({ ...efficient, sales: null }, thresholds)).toEqual([]);
  });
  it('rejects malformed numeric evidence and settings', () => {
    expect(reviewSignals({ ...evidence, cost: -1 }, thresholds)).toEqual([]);
    expect(reviewSignals({ ...evidence, clicks: NaN }, thresholds)).toEqual([]);
    expect(reviewSignals({ ...evidence, sales: 100, purchases: 1, outOfBudgetDays: 1.5 }, thresholds)).toEqual([]);
    expect(reviewSignals(evidence, { ...thresholds, minWasteClicks: Infinity })).toEqual([]);
  });
});
