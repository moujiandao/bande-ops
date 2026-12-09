import { productCoverage, type ProductAdMembership, type Coverage } from './coverage';
import { productPerformance, type ProductDay, type ProductPerformance, type ProductReportScope } from './product-performance';
import { reviewSignals, type ReviewEvidence, type ReviewSignal, type ReviewThresholds } from './review-signals';

export interface ProductReviewInput {
  sku: string;
  excluded: boolean;
  membership: ProductAdMembership[];
  membershipComplete: boolean;
  membershipFresh: boolean;
  performance: ProductDay[];
  report: ProductReportScope;
  reportFresh: boolean;
  reportMature: boolean;
  /** Product-level review requires an enabled association established by the caller. */
  active: boolean | null;
  /** Budget review belongs to campaigns. Product-level evidence cannot establish it. */
  thresholds: ReviewThresholds;
}

export interface ProductReview {
  coverage: Coverage;
  performance: ProductPerformance;
  signals: ReviewSignal[];
  excluded: boolean;
  report: ProductReportScope;
  reportFresh: boolean;
  reportMature: boolean;
}

/** Assemble product-grain evidence without assigning a shared campaign budget to a SKU. */
export function productReview(input: ProductReviewInput): ProductReview {
  const coverage = productCoverage(input.sku, input.membership, input.membershipComplete && input.membershipFresh);
  const performance = productPerformance(input.sku, input.performance, input.report);
  const evidence: ReviewEvidence = {
    state: input.active === true && coverage !== 'unknown' && coverage !== 'neither' ? 'enabled' : input.active === false ? 'paused' : null,
    complete: input.report.complete,
    fresh: input.reportFresh,
    mature: input.reportMature,
    cost: performance.costCents === null ? null : performance.costCents / 100,
    sales: performance.salesCents === null ? null : performance.salesCents / 100,
    clicks: performance.clicks,
    purchases: performance.purchases,
    supplySupportsAdditionalDemand: null,
    outOfBudgetDays: null,
  };
  return {
    coverage,
    performance,
    signals: input.excluded ? [] : reviewSignals(evidence, input.thresholds),
    excluded: input.excluded,
    report: input.report,
    reportFresh: input.reportFresh,
    reportMature: input.reportMature,
  };
}
