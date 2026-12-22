import { expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { fakeTargetSource } from './fake-target-review';
import { targetReview } from './target-review';
import { bidChoice } from './bid-choice';
import { interpret, validateChoices } from './target-bids';

const now = new Date();
const source = fakeTargetSource(now);
const review = targetReview(source, now);
const [automatic, keyword] = review.rows.map(r => r.proposal && bidChoice(r)).filter(Boolean);
it('binds all fields and excludes repeats before writing', () => {
  for (const patch of [{ key: '2:10:100' }, { kind: 'Keyword' as const }, { before: 94 }, { after: 61 }, { inherited: false }]) {
    expect(() => validateChoices(review, [{ ...automatic!, ...patch }])).toThrow();
  }
  expect(() => validateChoices(review, [automatic!, automatic!])).toThrow();
  expect(validateChoices(review, [automatic!, keyword!]).map(c => c.after)).toEqual([62, 114]);
});

it('interprets partial results independently and never infers provider success from readback', () => {
  const targets = [{ ...source.targets[0], inherited: false, bid: 62 }, source.targets[1]];
  expect(interpret(automatic!, 'success', targets).status).toBe('success');
  expect(interpret(keyword!, 'failure', targets).status).toBe('failure');
  expect(interpret(automatic!, 'unknown', targets).status).toBe('unknown');
  expect(interpret(automatic!, 'unknown', targets, true).status).toBe('reconciled');
  expect(interpret(keyword!, 'success', targets).status).toBe('unknown');
  expect(interpret(automatic!, 'success', [{ ...targets[0], inherited: true }]).status).toBe('unknown');
  expect(interpret(automatic!, 'success', []).status).toBe('unknown');
});

it.each([1, 100_001])('rejects a proposed US bid of %i cents before transport', after => {
  const outsideRange = {
    ...review, rows: review.rows.map(row => row.key === automatic!.key
      ? { ...row, proposal: { ...row.proposal!, next: after } } : row),
  };
  expect(() => validateChoices(outsideRange, [{ ...automatic!, after }])).toThrow('Stale bid');
});
