'use client';

import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { Badge } from '@/components/ui/badge';
import { acos, roas } from '@/lib/ads/metrics';
import { classifyCampaign, type CampaignFlag } from '@/lib/ads/classify';
import {
  recommendCampaignActions,
  type Recommendation,
} from '@/lib/ads/recommend';
import {
  campaignsToCsv,
  filterByState,
  filterByTargeting,
  paginateRows,
  searchCampaigns,
  sortCampaigns,
  summarizeCampaigns,
  type CampaignSortKey,
  type SortDirection,
  type StateFilter,
  type TargetingFilter,
} from '@/lib/ads/view';
import type { CampaignState, CampaignTargetingType } from '@/lib/ads/types';
import { applyCampaignChange } from './write-actions';

/**
 * Seller Central-inspired campaign manager table:
 * - Active filter chip bar (defaults to "Active status: All but archived")
 * - Toolbar with Create campaign, Search by name/ID, Filters, Columns picker,
 *   sync freshness pill, Preferences link, and CSV Export
 * - Dense sortable table with totals footer and pagination
 *
 * All UNKNOWN invariants hold: null budgets, dates, targeting types, metrics,
 * and divide-by-zero ACOS/ROAS render distinctly as Unknown (never 0).
 * Owner-only writes (pause, budget change) always require explicit two-step
 * confirmation before calling the audited server action.
 */

export type AdsTableRow = {
  marketplace_id: string;
  campaign_id: string;
  name: string;
  state: CampaignState;
  daily_budget: number | null;
  targeting_type: CampaignTargetingType | null;
  start_date: string | null;
  end_date: string | null;
  impressions: number | null;
  clicks: number | null;
  cost: number | null;
  sales: number | null;
};

type DerivedRow = AdsTableRow & {
  acos: number | null;
  roas: number | null;
  flags: CampaignFlag[];
  recommendations: Recommendation[];
};

type OptionalColumnKey =
  | 'country'
  | 'status'
  | 'type'
  | 'start_date'
  | 'end_date'
  | 'daily_budget'
  | 'cost'
  | 'sales'
  | 'acos'
  | 'roas'
  | 'impressions'
  | 'clicks'
  | 'recommendations';

const ALL_OPTIONAL_COLUMNS: Array<{
  key: OptionalColumnKey;
  label: string;
  defaultVisible: boolean;
}> = [
  { key: 'country', label: 'Country', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'type', label: 'Type', defaultVisible: true },
  { key: 'start_date', label: 'Campaign start date', defaultVisible: true },
  { key: 'end_date', label: 'Campaign end date', defaultVisible: true },
  { key: 'daily_budget', label: 'Campaign budget amount', defaultVisible: true },
  { key: 'cost', label: 'Spend', defaultVisible: true },
  { key: 'sales', label: 'Sales', defaultVisible: true },
  { key: 'acos', label: 'ACOS', defaultVisible: true },
  { key: 'roas', label: 'ROAS', defaultVisible: true },
  { key: 'impressions', label: 'Impressions', defaultVisible: false },
  { key: 'clicks', label: 'Clicks', defaultVisible: false },
  { key: 'recommendations', label: 'Recommendations', defaultVisible: true },
];

const DEFAULT_VISIBLE_COLUMNS = new Set<OptionalColumnKey>(
  ALL_OPTIONAL_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key),
);

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200] as const;

const STATE_FILTER_LABELS: Record<StateFilter, string> = {
  'all-but-archived': 'All but archived',
  all: 'All',
  enabled: 'Enabled',
  paused: 'Paused',
  archived: 'Archived',
};

const TARGETING_FILTER_LABELS: Record<TargetingFilter, string> = {
  all: 'All',
  automatic: 'Automatic Targeting',
  manual: 'Manual Targeting',
};

const MARKETPLACE_COUNTRY: Record<string, string> = {
  ATVPDKIKX0DER: 'United States',
  A2EUQ1WTGCTBG2: 'Canada',
  A1AM78C64UM0Y8: 'Mexico',
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(value);
}

function formatInteger(value: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatAcos(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

function formatRoas(value: number): string {
  return `${value.toFixed(2)}x`;
}

function formatCalendarDate(isoDate: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!parts) return isoDate;
  const date = new Date(
    Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])),
  );
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatSyncTimestamp(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(new Date(iso));
}

function UnknownCell({ title }: { title: string }) {
  return (
    <span title={title}>
      <Badge variant="soon">Unknown</Badge>
    </span>
  );
}

const flagMeta: Record<
  CampaignFlag,
  { label: string; title: string; className: string }
> = {
  'high-acos': {
    label: 'High ACOS',
    title: 'Computed ACOS is above your target - spend is inefficient.',
    className: 'border-red-500/30 bg-red-500/10 text-red-600',
  },
  'spend-no-sales': {
    label: 'Spend, no sales',
    title: 'This campaign spent money but reported zero attributed sales.',
    className: 'border-red-500/30 bg-red-500/10 text-red-600',
  },
  underspending: {
    label: 'Underspending',
    title: 'An enabled campaign barely spending against its daily budget.',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-600',
  },
};

const recKindLabel: Record<Recommendation['kind'], string> = {
  pause: 'Pause',
  'lower-budget': 'Lower budget',
  'raise-budget': 'Raise budget',
};

function Recommendations({ recs }: { recs: Recommendation[] }) {
  if (recs.length === 0) return <span className="text-xs text-faint">-</span>;
  return (
    <div className="flex flex-col gap-1">
      {recs.map((rec) => (
        <span
          key={rec.kind}
          title={rec.reason}
          className="inline-flex w-fit items-center gap-1 rounded-md border border-accent/30 bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent-strong"
        >
          {recKindLabel[rec.kind]}
          {rec.suggestedBudget !== undefined
            ? ` -> ${formatCurrency(rec.suggestedBudget)}`
            : ''}
        </span>
      ))}
    </div>
  );
}

function StatusPill({ state }: { state: CampaignState }) {
  if (state === 'enabled') {
    return (
      <span className="inline-flex items-center rounded bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
        Enabled
      </span>
    );
  }
  if (state === 'paused') {
    return (
      <span className="inline-flex items-center rounded bg-panel-muted px-2 py-0.5 text-xs font-medium text-muted">
        Paused
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded bg-panel-muted px-2 py-0.5 text-xs font-medium text-faint">
      Archived
    </span>
  );
}

/**
 * Seller Central-style Active toggle. Never performs a 1-click write to Amazon:
 * for owners on an enabled campaign, clicking arms an inline confirmation bar.
 * Paused/archived campaigns and staff sessions remain read-only.
 */
function ActiveToggle({
  row,
  isOwner,
}: {
  row: DerivedRow;
  isOwner: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isEnabled = row.state === 'enabled';
  const canPause = isOwner && isEnabled;

  function confirmPause() {
    setError(null);
    startTransition(async () => {
      try {
        await applyCampaignChange({
          campaignId: row.campaign_id,
          marketplaceId: row.marketplace_id,
          kind: 'pause',
        });
        setConfirming(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Pause failed.');
      }
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        role="switch"
        aria-checked={isEnabled}
        aria-label={
          canPause
            ? `Pause ${row.name}`
            : `${row.name} is ${row.state}`
        }
        disabled={!canPause || isPending}
        title={
          canPause
            ? 'Click to pause campaign (requires confirmation)'
            : isEnabled
              ? 'Enabled (owner role required to pause)'
              : `${row.state} (re-enabling is done in Seller Central)`
        }
        onClick={() => {
          setError(null);
          setConfirming((v) => !v);
        }}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
          isEnabled
            ? 'border-sky-700 bg-sky-700 dark:border-sky-500 dark:bg-sky-500'
            : 'border-border-strong bg-panel-muted'
        } ${canPause ? 'cursor-pointer hover:opacity-90' : 'cursor-default opacity-75'}`}
      >
        <span
          className={`inline-flex h-3.5 w-3.5 transform items-center justify-center rounded-full bg-white shadow transition-transform ${
            isEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
          }`}
        />
      </button>

      {confirming && canPause ? (
        <div className="flex flex-wrap items-center gap-1 rounded border border-border bg-panel p-1.5 shadow-sm">
          <button
            type="button"
            disabled={isPending}
            onClick={confirmPause}
            className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-medium text-white disabled:opacity-50"
          >
            {isPending ? 'Pausing...' : 'Confirm pause'}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => setConfirming(false)}
            className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted"
          >
            Cancel
          </button>
        </div>
      ) : null}

      {error ? <span className="text-[11px] text-red-600">{error}</span> : null}
    </div>
  );
}

/**
 * Inline budget cell matching Seller Central's "$10.00 - daily" pill.
 * For owners, clicking opens an inline editor with explicit Confirm / Cancel.
 */
function BudgetCell({
  row,
  isOwner,
}: {
  row: DerivedRow;
  isOwner: boolean;
}) {
  const suggested = row.recommendations.find(
    (r) => r.kind === 'lower-budget' && r.suggestedBudget !== undefined,
  )?.suggestedBudget;

  const defaultValue = () =>
    suggested !== undefined
      ? String(suggested)
      : row.daily_budget !== null
        ? String(row.daily_budget)
        : '';

  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function openEditor() {
    setValue(defaultValue());
    setError(null);
    setConfirming(false);
    setEditing(true);
  }

  function handleSave() {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter a positive budget.');
      return;
    }
    if (row.daily_budget !== null && parsed === row.daily_budget) {
      setError('Enter a different budget.');
      return;
    }
    const kind =
      row.daily_budget !== null && parsed < row.daily_budget
        ? 'lower-budget'
        : 'raise-budget';
    setError(null);
    startTransition(async () => {
      try {
        await applyCampaignChange({
          campaignId: row.campaign_id,
          marketplaceId: row.marketplace_id,
          kind,
          dailyBudget: parsed,
        });
        setConfirming(false);
        setEditing(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Budget update failed.');
      }
    });
  }

  if (!editing) {
    if (row.daily_budget === null) {
      return (
        <div className="flex items-center justify-end gap-1.5">
          <UnknownCell title="Amazon did not report a daily budget - flagged for review" />
          {isOwner ? (
            <button
              type="button"
              onClick={openEditor}
              className="text-[11px] text-accent underline hover:opacity-80"
            >
              Set
            </button>
          ) : null}
        </div>
      );
    }

    const label = `${formatCurrency(row.daily_budget)} - daily`;
    if (!isOwner) {
      return (
        <span className="inline-flex rounded border border-border bg-panel px-2 py-1 font-mono text-xs tabular-nums text-foreground">
          {label}
        </span>
      );
    }

    return (
      <button
        type="button"
        onClick={openEditor}
        title="Click to edit daily budget (requires confirmation)"
        className="inline-flex rounded border border-border bg-panel px-2 py-1 font-mono text-xs tabular-nums text-foreground transition-colors hover:border-border-strong hover:bg-panel-muted"
      >
        {label}
      </button>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        <input
          type="number"
          min={0}
          step="0.01"
          value={value}
          disabled={isPending}
          onChange={(e) => {
            setValue(e.target.value);
            setConfirming(false);
          }}
          aria-label={`Daily budget for ${row.name}`}
          className="w-20 rounded border border-border bg-panel px-1.5 py-0.5 text-right font-mono text-xs tabular-nums text-foreground focus:border-accent focus:outline-none"
        />
        {confirming ? (
          <button
            type="button"
            disabled={isPending}
            onClick={handleSave}
            className="rounded bg-accent px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground disabled:opacity-50"
          >
            {isPending ? 'Saving...' : 'Confirm'}
          </button>
        ) : (
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              const parsed = Number(value);
              if (!Number.isFinite(parsed) || parsed <= 0) {
                setError('Enter a positive budget.');
                return;
              }
              if (row.daily_budget !== null && parsed === row.daily_budget) {
                setError('Enter a different budget.');
                return;
              }
              setError(null);
              setConfirming(true);
            }}
            className="rounded border border-border bg-panel px-1.5 py-0.5 text-[11px] font-medium text-foreground hover:bg-panel-muted"
          >
            Save
          </button>
        )}
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            setEditing(false);
            setConfirming(false);
            setError(null);
          }}
          className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted"
        >
          Cancel
        </button>
      </div>
      {error ? <span className="text-[11px] text-red-600">{error}</span> : null}
    </div>
  );
}

function SortableHeader({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
  align = 'left',
}: {
  label: string;
  sortKey: CampaignSortKey;
  activeKey: CampaignSortKey;
  direction: SortDirection;
  onSort: (key: CampaignSortKey) => void;
  align?: 'left' | 'right';
}) {
  const isActive = activeKey === sortKey;
  return (
    <th
      className={`whitespace-nowrap px-3 py-2.5 text-xs font-semibold text-foreground ${
        align === 'right' ? 'text-right' : 'text-left'
      }`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 hover:text-accent ${
          align === 'right' ? 'flex-row-reverse' : ''
        }`}
      >
        <span>{label}</span>
        <span
          aria-hidden="true"
          className={`text-[10px] ${isActive ? 'text-foreground' : 'text-faint opacity-60'}`}
        >
          {isActive ? (direction === 'asc' ? '↑' : '↓') : '↕'}
        </span>
      </button>
    </th>
  );
}

export function AdsTable({
  rows,
  acosTarget,
  isOwner = false,
  lastSynced = null,
}: {
  rows: AdsTableRow[];
  /** ACOS target as a RATIO (0.25 = 25%); null = not set. Drives 'high-acos'. */
  acosTarget: number | null;
  /** Only owners get the write-back controls; staff are read-only. */
  isOwner?: boolean;
  /** Latest sync timestamp for the campaigns mirror. */
  lastSynced?: string | null;
}) {
  const [query, setQuery] = useState('');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all-but-archived');
  const [targetingFilter, setTargetingFilter] = useState<TargetingFilter>('all');
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const [sortKey, setSortKey] = useState<CampaignSortKey>('start_date');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const [visibleColumns, setVisibleColumns] = useState<Set<OptionalColumnKey>>(
    () => new Set(DEFAULT_VISIBLE_COLUMNS),
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [pageSize, setPageSize] = useState<number>(50);
  const [page, setPage] = useState<number>(1);

  const derived: DerivedRow[] = useMemo(
    () =>
      rows.map((row) => {
        const flags = classifyCampaign({
          state: row.state,
          cost: row.cost,
          sales: row.sales,
          dailyBudget: row.daily_budget,
          acosTarget,
        });
        return {
          ...row,
          acos: acos(row.cost, row.sales),
          roas: roas(row.sales, row.cost),
          flags,
          recommendations: recommendCampaignActions({
            state: row.state,
            cost: row.cost,
            sales: row.sales,
            dailyBudget: row.daily_budget,
            acosTarget,
            flags,
          }),
        };
      }),
    [rows, acosTarget],
  );

  const filteredAndSorted = useMemo(() => {
    let list = filterByState(derived, stateFilter);
    list = filterByTargeting(list, targetingFilter);
    if (onlyFlagged) {
      list = list.filter((row) => row.flags.length > 0);
    }
    list = searchCampaigns(list, query);
    return sortCampaigns(list, sortKey, sortDir);
  }, [derived, stateFilter, targetingFilter, onlyFlagged, query, sortKey, sortDir]);

  const totals = useMemo(
    () => summarizeCampaigns(filteredAndSorted),
    [filteredAndSorted],
  );

  const paginated = useMemo(
    () => paginateRows(filteredAndSorted, page, pageSize),
    [filteredAndSorted, page, pageSize],
  );

  const hasActiveFilters =
    stateFilter !== 'all' || targetingFilter !== 'all' || onlyFlagged;

  const rowKey = (r: { marketplace_id: string; campaign_id: string }) =>
    `${r.marketplace_id}:${r.campaign_id}`;

  const visibleSelectedRows = useMemo(
    () => filteredAndSorted.filter((r) => selectedKeys.has(rowKey(r))),
    [filteredAndSorted, selectedKeys],
  );

  const pageRowKeys = paginated.items.map(rowKey);
  const allPageSelected =
    pageRowKeys.length > 0 && pageRowKeys.every((k) => selectedKeys.has(k));

  function handleSort(key: CampaignSortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'state' ? 'asc' : 'desc');
    }
    setPage(1);
  }

  function toggleColumn(key: OptionalColumnKey) {
    setVisibleColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleSelectAllPage() {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        for (const k of pageRowKeys) next.delete(k);
      } else {
        for (const k of pageRowKeys) next.add(k);
      }
      return next;
    });
  }

  function toggleRowSelection(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handleExportCsv() {
    const exportRows =
      visibleSelectedRows.length > 0 ? visibleSelectedRows : filteredAndSorted;
    const csv = campaignsToCsv(exportRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ads-campaigns.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function copyCampaignId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
    } catch {
      // Clipboard unavailable in restricted contexts; ignore silently.
    }
  }

  const showCol = (key: OptionalColumnKey) => visibleColumns.has(key);
  const totalColumnCount = 4 + visibleColumns.size;

  return (
    <div className="flex flex-col rounded-panel border border-border bg-panel">
      {/* Top Filter Chip Bar (Seller Central style) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5 text-xs">
        <span className="font-semibold text-foreground">Filter</span>

        {stateFilter !== 'all' ? (
          <span className="inline-flex items-center gap-1.5 rounded border border-border-strong bg-panel-muted px-2 py-0.5 text-foreground">
            <span>
              <strong className="font-medium">Active status:</strong>{' '}
              {STATE_FILTER_LABELS[stateFilter]}
            </span>
            <button
              type="button"
              onClick={() => {
                setStateFilter('all');
                setPage(1);
              }}
              aria-label="Remove Active status filter"
              className="text-muted hover:text-foreground"
            >
              ×
            </button>
          </span>
        ) : null}

        {targetingFilter !== 'all' ? (
          <span className="inline-flex items-center gap-1.5 rounded border border-border-strong bg-panel-muted px-2 py-0.5 text-foreground">
            <span>
              <strong className="font-medium">Targeting:</strong>{' '}
              {TARGETING_FILTER_LABELS[targetingFilter]}
            </span>
            <button
              type="button"
              onClick={() => {
                setTargetingFilter('all');
                setPage(1);
              }}
              aria-label="Remove Targeting filter"
              className="text-muted hover:text-foreground"
            >
              ×
            </button>
          </span>
        ) : null}

        {onlyFlagged ? (
          <span className="inline-flex items-center gap-1.5 rounded border border-border-strong bg-panel-muted px-2 py-0.5 text-foreground">
            <span>
              <strong className="font-medium">Alerts:</strong> Flagged only
            </span>
            <button
              type="button"
              onClick={() => {
                setOnlyFlagged(false);
                setPage(1);
              }}
              aria-label="Remove Flagged only filter"
              className="text-muted hover:text-foreground"
            >
              ×
            </button>
          </span>
        ) : null}

        {hasActiveFilters ? (
          <button
            type="button"
            onClick={() => {
              setStateFilter('all');
              setTargetingFilter('all');
              setOnlyFlagged(false);
              setPage(1);
            }}
            className="text-sky-700 hover:underline dark:text-sky-400"
          >
            Remove all
          </button>
        ) : (
          <span className="text-muted">None</span>
        )}
      </div>

      {/* Main Action & View Toolbar */}
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/ads/drafts/new"
            className="rounded-md bg-foreground px-3.5 py-1.5 text-xs font-semibold text-background transition-opacity hover:opacity-90"
          >
            Create campaign
          </Link>

          <div className="relative">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="9" cy="9" r="6" />
                <path d="M13.5 13.5L17 17" strokeLinecap="round" />
              </svg>
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name"
              aria-label="Search campaigns by name or ID"
              className="w-56 rounded-md border border-border-strong bg-panel py-1.5 pr-3 pl-8 text-xs text-foreground placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            />
          </div>

          {/* Filter Dropdown */}
          <div>
            <button
              type="button"
              onClick={() => {
                setFiltersOpen((v) => !v);
                setColumnsOpen(false);
              }}
              aria-expanded={filtersOpen}
              aria-label="Filter campaigns"
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-panel-muted"
            >
              <svg className="h-3.5 w-3.5 text-muted" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M3 5h14M6 10h8M8.5 15h3" strokeLinecap="round" />
              </svg>
              <span>Filters</span>
            </button>

            {filtersOpen ? (
              <div className="absolute inset-x-4 top-full z-30 mt-1.5 rounded-md border border-border bg-panel p-3 shadow-lg sm:right-auto sm:w-64">
                <div className="flex flex-col gap-3 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-foreground">Active status</span>
                    <select
                      value={stateFilter}
                      onChange={(e) => {
                        setStateFilter(e.target.value as StateFilter);
                        setPage(1);
                      }}
                      className="rounded border border-border bg-panel px-2 py-1.5 text-xs text-foreground"
                    >
                      <option value="all-but-archived">All but archived</option>
                      <option value="all">All</option>
                      <option value="enabled">Enabled</option>
                      <option value="paused">Paused</option>
                      <option value="archived">Archived</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-foreground">Targeting type</span>
                    <select
                      value={targetingFilter}
                      onChange={(e) => {
                        setTargetingFilter(e.target.value as TargetingFilter);
                        setPage(1);
                      }}
                      className="rounded border border-border bg-panel px-2 py-1.5 text-xs text-foreground"
                    >
                      <option value="all">All</option>
                      <option value="automatic">Automatic Targeting</option>
                      <option value="manual">Manual Targeting</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2 text-foreground">
                    <input
                      type="checkbox"
                      checked={onlyFlagged}
                      onChange={(e) => {
                        setOnlyFlagged(e.target.checked);
                        setPage(1);
                      }}
                      className="rounded border-border"
                    />
                    <span>Only flagged campaigns</span>
                  </label>

                  <div className="flex justify-end border-t border-border pt-2">
                    <button
                      type="button"
                      onClick={() => setFiltersOpen(false)}
                      className="rounded bg-foreground px-2.5 py-1 text-xs font-medium text-background"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Right Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Columns Picker */}
          <div>
            <button
              type="button"
              onClick={() => {
                setColumnsOpen((v) => !v);
                setFiltersOpen(false);
              }}
              aria-expanded={columnsOpen}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 font-medium text-foreground hover:bg-panel-muted"
            >
              <span>Columns</span>
              <span aria-hidden="true" className="text-[10px] text-muted">▾</span>
            </button>

            {columnsOpen ? (
              <div className="absolute inset-x-4 top-full z-30 mt-1.5 rounded-md border border-border bg-panel p-3 shadow-lg sm:left-auto sm:w-56">
                <div className="mb-2 flex items-center justify-between border-b border-border pb-1.5">
                  <span className="font-semibold text-foreground">Customize columns</span>
                  <button
                    type="button"
                    onClick={() => setVisibleColumns(new Set(DEFAULT_VISIBLE_COLUMNS))}
                    className="text-[11px] text-accent hover:underline"
                  >
                    Reset
                  </button>
                </div>
                <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
                  {ALL_OPTIONAL_COLUMNS.map((col) => (
                    <label
                      key={col.key}
                      className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
                    >
                      <input
                        type="checkbox"
                        checked={visibleColumns.has(col.key)}
                        onChange={() => toggleColumn(col.key)}
                        className="rounded border-border"
                      />
                      <span>{col.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {lastSynced ? (
            <span
              title="Synced mirror timestamp (campaigns and metrics are read from local mirror)"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-panel-muted px-2.5 py-1.5 text-xs text-muted"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
                <rect x="3" y="4" width="14" height="13" rx="2" />
                <path d="M3 8h14M7 2v4M13 2v4" strokeLinecap="round" />
              </svg>
              <span>Synced {formatSyncTimestamp(lastSynced)}</span>
            </span>
          ) : null}

          <Link
            href="/ads/preferences"
            aria-label="Ads preferences"
            title="Ads preferences"
            className="inline-flex items-center justify-center rounded-md border border-border p-1.5 text-muted hover:bg-panel-muted hover:text-foreground"
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="10" cy="10" r="3" />
              <path
                d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"
                strokeLinecap="round"
              />
            </svg>
          </Link>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredAndSorted.length === 0}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 font-medium text-foreground hover:bg-panel-muted disabled:opacity-50"
          >
            <span>
              {visibleSelectedRows.length > 0
                ? `Export (${visibleSelectedRows.length})`
                : 'Export'}
            </span>
          </button>
        </div>
      </div>

      {/* Horizontally Scrollable Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border bg-panel-muted/50">
              <th className="w-9 px-3 py-2.5 text-left">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleSelectAllPage}
                  aria-label="Select all campaigns on this page"
                  className="rounded border-border"
                />
              </th>
              <th
                className="w-8 px-1.5 py-2.5 text-center text-muted"
                title="Campaign alerts and flags"
                aria-label="Alerts"
              >
                ▲
              </th>
              <th className="w-16 px-2 py-2.5 text-left text-xs font-semibold text-foreground">
                Active
              </th>
              <SortableHeader
                label="Campaign name"
                sortKey="name"
                activeKey={sortKey}
                direction={sortDir}
                onSort={handleSort}
              />
              {showCol('country') ? (
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold text-foreground">
                  Country
                </th>
              ) : null}
              {showCol('status') ? (
                <SortableHeader
                  label="Status"
                  sortKey="state"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                />
              ) : null}
              {showCol('type') ? (
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold text-foreground">
                  Type
                </th>
              ) : null}
              {showCol('start_date') ? (
                <SortableHeader
                  label="Campaign start date"
                  sortKey="start_date"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                />
              ) : null}
              {showCol('end_date') ? (
                <SortableHeader
                  label="Campaign end date"
                  sortKey="end_date"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                />
              ) : null}
              {showCol('daily_budget') ? (
                <SortableHeader
                  label="Campaign budget amount"
                  sortKey="daily_budget"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                  align="right"
                />
              ) : null}
              {showCol('cost') ? (
                <SortableHeader
                  label="Spend"
                  sortKey="cost"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                  align="right"
                />
              ) : null}
              {showCol('sales') ? (
                <SortableHeader
                  label="Sales"
                  sortKey="sales"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                  align="right"
                />
              ) : null}
              {showCol('acos') ? (
                <SortableHeader
                  label="ACOS"
                  sortKey="acos"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                  align="right"
                />
              ) : null}
              {showCol('roas') ? (
                <SortableHeader
                  label="ROAS"
                  sortKey="roas"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                  align="right"
                />
              ) : null}
              {showCol('impressions') ? (
                <SortableHeader
                  label="Impressions"
                  sortKey="impressions"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                  align="right"
                />
              ) : null}
              {showCol('clicks') ? (
                <SortableHeader
                  label="Clicks"
                  sortKey="clicks"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={handleSort}
                  align="right"
                />
              ) : null}
              {showCol('recommendations') ? (
                <th className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold text-foreground">
                  Recommendations
                </th>
              ) : null}
            </tr>
          </thead>

          <tbody>
            {paginated.items.length === 0 ? (
              <tr>
                <td
                  colSpan={totalColumnCount}
                  className="px-4 py-10 text-center text-sm text-muted"
                >
                  {query.trim()
                    ? `No campaigns match "${query.trim()}".`
                    : 'No campaigns match the active filters.'}
                </td>
              </tr>
            ) : (
              paginated.items.map((row) => {
                const key = rowKey(row);
                const isSelected = selectedKeys.has(key);
                const isExpanded = expandedRowKey === key;
                const country =
                  MARKETPLACE_COUNTRY[row.marketplace_id] ?? row.marketplace_id;

                return (
                  <tr
                    key={key}
                    className={`border-b border-border transition-colors hover:bg-panel-muted/40 ${
                      isSelected ? 'bg-accent-soft/30' : ''
                    }`}
                  >
                    {/* Checkbox */}
                    <td className="px-3 py-2.5 align-middle">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleRowSelection(key)}
                        aria-label={`Select ${row.name}`}
                        className="rounded border-border"
                      />
                    </td>

                    {/* Alert / Flag icon */}
                    <td className="px-1.5 py-2.5 text-center align-middle">
                      {row.flags.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRowKey(isExpanded ? null : key)
                          }
                          title={row.flags
                            .map((f) => `${flagMeta[f].label}: ${flagMeta[f].title}`)
                            .join('\n')}
                          aria-label={`${row.flags.length} alert${row.flags.length === 1 ? '' : 's'} for ${row.name}`}
                          className="text-amber-600 hover:opacity-80 dark:text-amber-400"
                        >
                          ⚠
                        </button>
                      ) : null}
                    </td>

                    {/* Active toggle */}
                    <td className="px-2 py-2.5 align-middle">
                      <ActiveToggle row={row} isOwner={isOwner} />
                    </td>

                    {/* Campaign name + ID + 3-dot quick actions */}
                    <td className="min-w-64 max-w-sm px-3 py-2.5 align-middle">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRowKey(isExpanded ? null : key)
                            }
                            className="block truncate text-left font-medium text-sky-700 hover:underline dark:text-sky-400"
                            title={row.name}
                          >
                            {row.name}
                          </button>
                          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-muted">
                            <span>{row.campaign_id}</span>
                            {copiedId === row.campaign_id ? (
                              <span className="text-[10px] text-accent">Copied</span>
                            ) : null}
                          </div>
                          {isExpanded ? (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {row.flags.length > 0 ? (
                                row.flags.map((flag) => (
                                  <Badge
                                    key={flag}
                                    className={flagMeta[flag].className}
                                  >
                                    {flagMeta[flag].label}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-[11px] text-muted">
                                  No active flags
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => copyCampaignId(row.campaign_id)}
                                className="text-[11px] text-accent underline"
                              >
                                Copy ID
                              </button>
                            </div>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRowKey(isExpanded ? null : key)
                          }
                          aria-label={`Details for ${row.name}`}
                          title="Toggle campaign flags and actions"
                          className="shrink-0 rounded px-1 py-0.5 text-muted hover:bg-panel-muted hover:text-foreground"
                        >
                          ⋮
                        </button>
                      </div>
                    </td>

                    {showCol('country') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 align-middle text-foreground">
                        {country}
                      </td>
                    ) : null}

                    {showCol('status') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                        <StatusPill state={row.state} />
                      </td>
                    ) : null}

                    {showCol('type') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                        <div className="font-medium text-foreground">
                          Sponsored Products
                        </div>
                        <div className="text-[11px] text-muted">
                          {row.targeting_type === 'automatic'
                            ? 'Automatic Targeting'
                            : row.targeting_type === 'manual'
                              ? 'Manual Targeting'
                              : 'Targeting unknown'}
                        </div>
                      </td>
                    ) : null}

                    {showCol('start_date') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                        {row.start_date ? (
                          <span className="inline-flex rounded bg-panel-muted px-2 py-1 text-xs text-foreground">
                            {formatCalendarDate(row.start_date)}
                          </span>
                        ) : (
                          <UnknownCell title="Start date not yet synced from Amazon" />
                        )}
                      </td>
                    ) : null}

                    {showCol('end_date') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                        {row.end_date ? (
                          <span className="inline-flex rounded border border-border bg-panel px-2 py-1 text-xs text-foreground">
                            {formatCalendarDate(row.end_date)}
                          </span>
                        ) : (
                          <UnknownCell title="Campaign end date unavailable" />
                        )}
                      </td>
                    ) : null}

                    {showCol('daily_budget') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle">
                        <BudgetCell row={row} isOwner={isOwner} />
                      </td>
                    ) : null}

                    {showCol('cost') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle">
                        {row.cost === null ? (
                          <UnknownCell title="No ad spend reported - flagged for review" />
                        ) : (
                          <span className="font-mono tabular-nums text-foreground">
                            {formatCurrency(row.cost)}
                          </span>
                        )}
                      </td>
                    ) : null}

                    {showCol('sales') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle">
                        {row.sales === null ? (
                          <UnknownCell title="No sales reported - flagged for review" />
                        ) : (
                          <span className="font-mono tabular-nums text-foreground">
                            {formatCurrency(row.sales)}
                          </span>
                        )}
                      </td>
                    ) : null}

                    {showCol('acos') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle">
                        {row.acos === null ? (
                          <UnknownCell title="ACOS is UNKNOWN (no sales or no spend data) - never shown as 0%" />
                        ) : (
                          <span className="font-mono tabular-nums text-foreground">
                            {formatAcos(row.acos)}
                          </span>
                        )}
                      </td>
                    ) : null}

                    {showCol('roas') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle">
                        {row.roas === null ? (
                          <UnknownCell title="ROAS is UNKNOWN (no spend or no sales data) - never shown as 0x" />
                        ) : (
                          <span className="font-mono tabular-nums text-foreground">
                            {formatRoas(row.roas)}
                          </span>
                        )}
                      </td>
                    ) : null}

                    {showCol('impressions') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle">
                        {row.impressions === null ? (
                          <UnknownCell title="Impressions not reported" />
                        ) : (
                          <span className="font-mono tabular-nums text-foreground">
                            {formatInteger(row.impressions)}
                          </span>
                        )}
                      </td>
                    ) : null}

                    {showCol('clicks') ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle">
                        {row.clicks === null ? (
                          <UnknownCell title="Clicks not reported" />
                        ) : (
                          <span className="font-mono tabular-nums text-foreground">
                            {formatInteger(row.clicks)}
                          </span>
                        )}
                      </td>
                    ) : null}

                    {showCol('recommendations') ? (
                      <td className="px-3 py-2.5 align-middle">
                        <Recommendations recs={row.recommendations} />
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>

          {/* Totals Summary Row (Seller Central style) */}
          <tfoot>
            <tr className="border-t border-border bg-panel-muted/60 font-semibold text-foreground">
              <td colSpan={4} className="px-3 py-2.5 text-xs">
                Total: {totals.totalCount}
                {visibleSelectedRows.length > 0 ? (
                  <span className="ml-2 font-normal text-muted">
                    ({visibleSelectedRows.length} selected)
                  </span>
                ) : null}
              </td>
              {showCol('country') ? <td className="px-3 py-2.5" /> : null}
              {showCol('status') ? <td className="px-3 py-2.5" /> : null}
              {showCol('type') ? <td className="px-3 py-2.5" /> : null}
              {showCol('start_date') ? <td className="px-3 py-2.5" /> : null}
              {showCol('end_date') ? <td className="px-3 py-2.5" /> : null}
              {showCol('daily_budget') ? (
                <td
                  className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums"
                  title={
                    totals.dailyBudget.unknownCount > 0
                      ? `${totals.dailyBudget.unknownCount} campaign(s) with UNKNOWN budget excluded`
                      : undefined
                  }
                >
                  {totals.dailyBudget.sum === null
                    ? '-'
                    : `${formatCurrency(totals.dailyBudget.sum)}${totals.dailyBudget.unknownCount > 0 ? '*' : ''}`}
                </td>
              ) : null}
              {showCol('cost') ? (
                <td
                  className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums"
                  title={
                    totals.cost.unknownCount > 0
                      ? `${totals.cost.unknownCount} campaign(s) with UNKNOWN spend excluded`
                      : undefined
                  }
                >
                  {totals.cost.sum === null
                    ? '-'
                    : `${formatCurrency(totals.cost.sum)}${totals.cost.unknownCount > 0 ? '*' : ''}`}
                </td>
              ) : null}
              {showCol('sales') ? (
                <td
                  className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums"
                  title={
                    totals.sales.unknownCount > 0
                      ? `${totals.sales.unknownCount} campaign(s) with UNKNOWN sales excluded`
                      : undefined
                  }
                >
                  {totals.sales.sum === null
                    ? '-'
                    : `${formatCurrency(totals.sales.sum)}${totals.sales.unknownCount > 0 ? '*' : ''}`}
                </td>
              ) : null}
              {showCol('acos') ? (
                <td
                  className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums"
                  title={
                    totals.ratioUnknownCount > 0
                      ? `${totals.ratioUnknownCount} campaign(s) with UNKNOWN spend or sales excluded`
                      : undefined
                  }
                >
                  {totals.acos === null
                    ? '-'
                    : `${formatAcos(totals.acos)}${totals.ratioUnknownCount > 0 ? '*' : ''}`}
                </td>
              ) : null}
              {showCol('roas') ? (
                <td
                  className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums"
                  title={
                    totals.ratioUnknownCount > 0
                      ? `${totals.ratioUnknownCount} campaign(s) with UNKNOWN spend or sales excluded`
                      : undefined
                  }
                >
                  {totals.roas === null
                    ? '-'
                    : `${formatRoas(totals.roas)}${totals.ratioUnknownCount > 0 ? '*' : ''}`}
                </td>
              ) : null}
              {showCol('impressions') ? (
                <td
                  className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums"
                  title={
                    totals.impressions.unknownCount > 0
                      ? `${totals.impressions.unknownCount} campaign(s) with UNKNOWN impressions excluded`
                      : undefined
                  }
                >
                  {totals.impressions.sum === null
                    ? '-'
                    : `${formatInteger(totals.impressions.sum)}${totals.impressions.unknownCount > 0 ? '*' : ''}`}
                </td>
              ) : null}
              {showCol('clicks') ? (
                <td
                  className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums"
                  title={
                    totals.clicks.unknownCount > 0
                      ? `${totals.clicks.unknownCount} campaign(s) with UNKNOWN clicks excluded`
                      : undefined
                  }
                >
                  {totals.clicks.sum === null
                    ? '-'
                    : `${formatInteger(totals.clicks.sum)}${totals.clicks.unknownCount > 0 ? '*' : ''}`}
                </td>
              ) : null}
              {showCol('recommendations') ? <td className="px-3 py-2.5" /> : null}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Pagination Bar (Seller Central style) */}
      <div className="flex flex-wrap items-center justify-end gap-4 border-t border-border px-4 py-2.5 text-xs text-muted">
        <label className="flex items-center gap-2">
          <span>Results per page:</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            aria-label="Results per page"
            className="rounded border border-border bg-panel px-2 py-1 text-xs text-foreground"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>

        <span className="tabular-nums text-foreground">
          {paginated.totalItems === 0
            ? '0 results'
            : `${paginated.startIndex}-${paginated.endIndex} of ${paginated.totalItems} results`}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={paginated.page <= 1}
            onClick={() => setPage(Math.max(1, paginated.page - 1))}
            aria-label="Previous page"
            className="rounded border border-border px-2 py-1 text-foreground hover:bg-panel-muted disabled:opacity-40"
          >
            ‹
          </button>
          <button
            type="button"
            disabled={paginated.page >= paginated.totalPages}
            onClick={() => setPage(Math.min(paginated.totalPages, paginated.page + 1))}
            aria-label="Next page"
            className="rounded border border-border px-2 py-1 text-foreground hover:bg-panel-muted disabled:opacity-40"
          >
            ›
          </button>
        </div>
      </div>
    </div>
  );
}
