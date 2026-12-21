import { targetWindow, type CurrentTarget, type TargetHistory } from './target-review';

export function fakeTargetSource(now: Date) {
  const { start, end } = targetWindow(now);
  const targets: CurrentTarget[] = ['Close match', 'Pocket notebook', 'Stationery', 'Loose match'].map((name, index) => ({
    campaignId: String(index + 1), campaign: index === 0 || index === 3 ? 'Discovery' : 'Notebook sales',
    adGroupId: String(index + 10), group: 'Group ' + (index + 1), name, targetId: String(index + 100),
    kind: index === 1 ? 'Keyword' : index === 2 ? 'Product' : 'Automatic',
    bid: index === 2 ? null : 95, inherited: index === 0, editable: index !== 3,
  }));
  const history: TargetHistory[] = [targetWindow(now, 4).start, start, end].map(date => ({
    startDate: date, endDate: date, generatedAt: now.toISOString(),
    days: targets.map((target, index) => ({
      ...target, date, clicks: 6, costCents: index === 1 ? 225 : 710, salesCents: 1000,
    })),
  }));
  return { targets, history, observedAt: now.toISOString() };
}
