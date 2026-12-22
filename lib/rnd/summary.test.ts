import { expect, it } from 'vitest';
import { missingCount, parseSummary, summaryIsStale, summaryRubric } from './summary';

it('requires one ordered finding for every lane criterion', () => {
  for (const lane of Object.keys(summaryRubric) as (keyof typeof summaryRubric)[]) {
    const checklist = summaryRubric[lane].map(({ key }) => ({ key, status: 'missing', detail: 'No saved evidence' }));
    const parsed = parseSummary({ short_summary: 'Brief', summary_markdown: 'No evidence yet', checklist }, lane);
    expect(parsed.checklist_json.map(item => item.key)).toEqual(summaryRubric[lane].map(item => item.key));
    expect(missingCount(parsed)).toBe(checklist.length);
    expect(() => parseSummary({ short_summary: 'Brief', summary_markdown: 'Text', checklist: checklist.toReversed() }, lane)).toThrow();
    expect(() => parseSummary({ short_summary: 'Brief', summary_markdown: 'Text', checklist: checklist.slice(1) }, lane)).toThrow();
  }
});

it('uses saved content version rather than board update time for staleness', () => {
  const summary = { source_updated_at: '2026-12-21T00:00:00Z' };
  expect(summaryIsStale(summary, '2026-12-21T00:00:00Z')).toBe(false);
  expect(summaryIsStale(summary, '2026-12-21T00:00:01Z')).toBe(true);
  expect(summaryIsStale({ source_updated_at: '2026-12-21T00:00:00.123456+00:00' },
    '2026-12-21T00:00:00.123457Z')).toBe(true);
  expect(summaryIsStale(summary, null)).toBe(false);
});
