import type { TargetReview } from './target-review';

// Amazon Sponsored Products bid constraints for the US marketplace, in cents.
export function isUsTargetBid(cents: number) {
  return Number.isInteger(cents) && cents >= 2 && cents <= 100_000;
}

export function bidChoice({ key, kind, bid, inherited, proposal }: TargetReview['rows'][number]) {
  return { key, kind, before: bid!, inherited: !!inherited, after: proposal!.next };
}
export type Choice = ReturnType<typeof bidChoice>;
