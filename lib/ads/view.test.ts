import { describe, it, expect } from 'vitest';
import {
  searchCampaigns,
  filterByState,
  filterByTargeting,
  sortBySpend,
  sortByAcos,
  sortCampaigns,
  summarizeCampaigns,
  paginateRows,
  campaignsToCsv,
  type SearchableCampaign,
  type SortableCampaignRow,
} from './view';

// Pure helpers behind the ads table's search + sort UX. The load-bearing
// invariant lives in the sorts: an UNKNOWN (null) spend or ACOS must NOT be
// treated as 0 — it sorts to the end, never to the front of a lowest-first view.

describe('searchCampaigns', () => {
  const rows: SearchableCampaign[] = [
    { name: 'Brand Defense', state: 'enabled' },
    { name: 'Auto Discovery', state: 'paused' },
    { name: 'Holiday Push', state: 'archived' },
  ];

  const cases: Array<{ name: string; query: string; expect: string[] }> = [
    {
      name: 'empty query returns all rows (no filter)',
      query: '',
      expect: ['Brand Defense', 'Auto Discovery', 'Holiday Push'],
    },
    {
      name: 'whitespace-only query returns all rows',
      query: '   ',
      expect: ['Brand Defense', 'Auto Discovery', 'Holiday Push'],
    },
    {
      name: 'matches on name, case-insensitively',
      query: 'brand',
      expect: ['Brand Defense'],
    },
    {
      name: 'matches on state',
      query: 'paused',
      expect: ['Auto Discovery'],
    },
    {
      name: 'trims surrounding whitespace before matching',
      query: '  holiday  ',
      expect: ['Holiday Push'],
    },
    {
      name: 'no match returns empty',
      query: 'nonexistent',
      expect: [],
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      expect(searchCampaigns(rows, c.query).map((r) => r.name)).toEqual(c.expect);
    });
  }

  it('preserves the caller row type (generic passthrough)', () => {
    const tagged = [{ name: 'Keep', state: 'enabled', extra: 42 }];
    expect(searchCampaigns(tagged, 'keep')[0].extra).toBe(42);
  });

  it('does not mutate the input array', () => {
    const input = [...rows];
    searchCampaigns(input, 'brand');
    expect(input).toEqual(rows);
  });
});

describe('sortBySpend', () => {
  const make = (cost: number | null) => ({ cost });

  it('asc orders known spend lowest first', () => {
    const result = sortBySpend([make(5), make(0), make(12)], 'asc');
    expect(result.map((r) => r.cost)).toEqual([0, 5, 12]);
  });

  it('desc orders known spend highest first', () => {
    const result = sortBySpend([make(5), make(0), make(12)], 'desc');
    expect(result.map((r) => r.cost)).toEqual([12, 5, 0]);
  });

  it('UNKNOWN (null) is NOT treated as 0: it sorts to the END in asc', () => {
    const result = sortBySpend([make(null), make(3), make(0)], 'asc');
    expect(result.map((r) => r.cost)).toEqual([0, 3, null]);
    expect(result[0].cost).not.toBeNull();
  });

  it('UNKNOWN (null) also sorts to the END in desc (not as highest)', () => {
    const result = sortBySpend([make(null), make(3), make(0)], 'desc');
    expect(result.map((r) => r.cost)).toEqual([3, 0, null]);
    expect(result[result.length - 1].cost).toBeNull();
  });

  it('a true 0 sorts ahead of UNKNOWN — the two stay distinguishable', () => {
    const result = sortBySpend([make(null), make(0)], 'asc');
    expect(result.map((r) => r.cost)).toEqual([0, null]);
  });

  it('does not mutate the input array', () => {
    const input = [make(5), make(1)];
    const snapshot = input.map((r) => r.cost);
    sortBySpend(input, 'asc');
    expect(input.map((r) => r.cost)).toEqual(snapshot);
  });
});

describe('sortByAcos', () => {
  const make = (acos: number | null, id?: string) => ({ acos, id });

  it('asc orders known ACOS lowest (best) first', () => {
    const result = sortByAcos([make(0.5), make(0.1), make(0.3)], 'asc');
    expect(result.map((r) => r.acos)).toEqual([0.1, 0.3, 0.5]);
  });

  it('desc orders known ACOS highest (worst) first', () => {
    const result = sortByAcos([make(0.5), make(0.1), make(0.3)], 'desc');
    expect(result.map((r) => r.acos)).toEqual([0.5, 0.3, 0.1]);
  });

  it('UNKNOWN ACOS (null) sorts to the END in asc, never as best', () => {
    const result = sortByAcos([make(null), make(0.2), make(0)], 'asc');
    expect(result.map((r) => r.acos)).toEqual([0, 0.2, null]);
  });

  it('UNKNOWN ACOS (null) also sorts to the END in desc', () => {
    const result = sortByAcos([make(null), make(0.2), make(0)], 'desc');
    expect(result.map((r) => r.acos)).toEqual([0.2, 0, null]);
  });

  it('keeps multiple UNKNOWN rows together at the end, stably', () => {
    const result = sortByAcos(
      [make(null, 'a'), make(0.7, 'b'), make(null, 'c')],
      'asc',
    );
    expect(result.map((r) => r.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('searchCampaigns by campaign_id', () => {
  it('matches campaign_id case-insensitively', () => {
    const rows: SearchableCampaign[] = [
      { name: 'Auto Pediatrics', state: 'enabled', campaign_id: 'A09298402KOCW8B032N1Z' },
      { name: 'Auto EMT', state: 'enabled', campaign_id: 'A00965451UBBNWB1XWAY4' },
    ];
    expect(searchCampaigns(rows, 'kocw8b').map((r) => r.name)).toEqual([
      'Auto Pediatrics',
    ]);
  });
});

describe('filterByState', () => {
  const rows = [
    { name: 'E', state: 'enabled' as const },
    { name: 'P', state: 'paused' as const },
    { name: 'A', state: 'archived' as const },
  ];

  it('all-but-archived excludes archived rows', () => {
    expect(filterByState(rows, 'all-but-archived').map((r) => r.name)).toEqual(['E', 'P']);
  });

  it('all returns every row', () => {
    expect(filterByState(rows, 'all').map((r) => r.name)).toEqual(['E', 'P', 'A']);
  });

  it('exact state matches only that state', () => {
    expect(filterByState(rows, 'paused').map((r) => r.name)).toEqual(['P']);
  });
});

describe('filterByTargeting', () => {
  const rows = [
    { name: 'Auto', targeting_type: 'automatic' as const },
    { name: 'Manual', targeting_type: 'manual' as const },
    { name: 'Unknown', targeting_type: null },
  ];

  it('returns all when filter is all', () => {
    expect(filterByTargeting(rows, 'all')).toHaveLength(3);
  });

  it('filters to automatic or manual and excludes null', () => {
    expect(filterByTargeting(rows, 'automatic').map((r) => r.name)).toEqual(['Auto']);
    expect(filterByTargeting(rows, 'manual').map((r) => r.name)).toEqual(['Manual']);
  });
});

describe('sortCampaigns', () => {
  const base = (overrides: Partial<SortableCampaignRow>): SortableCampaignRow => ({
    name: 'A',
    state: 'enabled',
    start_date: null,
    end_date: null,
    daily_budget: null,
    impressions: null,
    clicks: null,
    cost: null,
    sales: null,
    acos: null,
    roas: null,
    ...overrides,
  });

  it('sorts start_date desc with null (UNKNOWN) at the bottom', () => {
    const rows = [
      base({ name: 'Unknown', start_date: null }),
      base({ name: 'Older', start_date: '2026-01-10' }),
      base({ name: 'Newer', start_date: '2026-04-11' }),
    ];
    expect(sortCampaigns(rows, 'start_date', 'desc').map((r) => r.name)).toEqual([
      'Newer',
      'Older',
      'Unknown',
    ]);
    expect(sortCampaigns(rows, 'start_date', 'asc').map((r) => r.name)).toEqual([
      'Older',
      'Newer',
      'Unknown',
    ]);
  });

  it('sorts daily_budget with null at the bottom in both directions', () => {
    const rows = [
      base({ name: 'Unknown', daily_budget: null }),
      base({ name: 'Low', daily_budget: 10 }),
      base({ name: 'High', daily_budget: 50 }),
    ];
    expect(sortCampaigns(rows, 'daily_budget', 'asc').map((r) => r.name)).toEqual([
      'Low',
      'High',
      'Unknown',
    ]);
    expect(sortCampaigns(rows, 'daily_budget', 'desc').map((r) => r.name)).toEqual([
      'High',
      'Low',
      'Unknown',
    ]);
  });
});

describe('summarizeCampaigns', () => {
  it('sums known values, counts unknowns, and computes aggregate ACOS/ROAS', () => {
    const summary = summarizeCampaigns([
      { daily_budget: 10, impressions: 1000, clicks: 20, cost: 25, sales: 100 },
      { daily_budget: null, impressions: null, clicks: null, cost: 15, sales: 100 },
    ]);
    expect(summary.totalCount).toBe(2);
    expect(summary.dailyBudget).toEqual({ sum: 10, knownCount: 1, unknownCount: 1 });
    expect(summary.cost).toEqual({ sum: 40, knownCount: 2, unknownCount: 0 });
    expect(summary.sales).toEqual({ sum: 200, knownCount: 2, unknownCount: 0 });
    expect(summary.acos).toBeCloseTo(0.2);
    expect(summary.roas).toBeCloseTo(5);
  });

  it('returns null sum (never 0) when all rows are UNKNOWN', () => {
    const summary = summarizeCampaigns([
      { daily_budget: null, impressions: null, clicks: null, cost: null, sales: null },
    ]);
    expect(summary.dailyBudget.sum).toBeNull();
    expect(summary.cost.sum).toBeNull();
    expect(summary.acos).toBeNull();
    expect(summary.roas).toBeNull();
    expect(summary.ratioUnknownCount).toBe(1);
  });

  it('excludes rows with partial UNKNOWN cost/sales from aggregate ACOS and ROAS', () => {
    const summary = summarizeCampaigns([
      { daily_budget: 10, impressions: 100, clicks: 5, cost: 100, sales: null },
      { daily_budget: 10, impressions: 100, clicks: 5, cost: 10, sales: 100 },
    ]);
    expect(summary.cost.sum).toBe(110);
    expect(summary.sales.sum).toBe(100);
    // Only the paired row (10 / 100 = 10%) enters the ratio, never 110 / 100.
    expect(summary.acos).toBeCloseTo(0.1);
    expect(summary.roas).toBeCloseTo(10);
    expect(summary.ratioUnknownCount).toBe(1);
  });
});

describe('paginateRows', () => {
  const items = [1, 2, 3, 4, 5];

  it('returns 1-indexed bounds and sliced items', () => {
    expect(paginateRows(items, 1, 2)).toEqual({
      items: [1, 2],
      page: 1,
      pageSize: 2,
      totalItems: 5,
      totalPages: 3,
      startIndex: 1,
      endIndex: 2,
    });
    expect(paginateRows(items, 3, 2)).toEqual({
      items: [5],
      page: 3,
      pageSize: 2,
      totalItems: 5,
      totalPages: 3,
      startIndex: 5,
      endIndex: 5,
    });
  });

  it('clamps out-of-range pages safely and handles empty arrays', () => {
    expect(paginateRows(items, 99, 2).page).toBe(3);
    expect(paginateRows([], 2, 25)).toEqual({
      items: [],
      page: 1,
      pageSize: 25,
      totalItems: 0,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
    });
  });
});

describe('campaignsToCsv', () => {
  it('serializes rows, leaves UNKNOWNs blank, and neutralizes formula prefixes', () => {
    const csv = campaignsToCsv([
      {
        campaign_id: 'C1',
        name: '=HYPERLINK("bad"), "quoted"',
        marketplace_id: 'ATVPDKIKX0DER',
        state: 'enabled',
        targeting_type: 'automatic',
        start_date: '2026-04-11',
        end_date: null,
        daily_budget: 10,
        impressions: null,
        clicks: null,
        cost: 20,
        sales: 100,
        acos: 0.2,
        roas: 5,
      },
    ]);
    const [header, line] = csv.split('\r\n');
    expect(header).toContain('Campaign ID,Campaign Name');
    expect(line).toBe(
      `C1,"'=HYPERLINK(""bad""), ""quoted""",ATVPDKIKX0DER,enabled,automatic,2026-04-11,,10,,,20,100,0.2000,5.00`,
    );
  });

  it('neutralizes formula prefixes even after leading whitespace', () => {
    const csv = campaignsToCsv([
      {
        campaign_id: 'C2',
        name: ' =1+1',
        marketplace_id: 'ATVPDKIKX0DER',
        state: 'enabled',
        targeting_type: null,
        start_date: null,
        end_date: null,
        daily_budget: null,
        impressions: null,
        clicks: null,
        cost: null,
        sales: null,
        acos: null,
        roas: null,
      },
    ]);
    const [, line] = csv.split('\r\n');
    expect(line.startsWith("C2,' =1+1,")).toBe(true);
  });
});
