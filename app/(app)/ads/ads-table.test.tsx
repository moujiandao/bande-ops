// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const applyCampaignChangeMock = vi.fn();

vi.mock('./write-actions', () => ({
  applyCampaignChange: (...args: unknown[]) => applyCampaignChangeMock(...args),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { AdsTable, type AdsTableRow } from './ads-table';

const sampleRows: AdsTableRow[] = [
  {
    marketplace_id: 'ATVPDKIKX0DER',
    campaign_id: 'A09298402KOCW8B032N1Z',
    name: '2026_DISCOVER_AUTO_pediatrics_tall',
    state: 'enabled',
    daily_budget: 10,
    targeting_type: 'automatic',
    start_date: '2026-04-11',
    end_date: null,
    impressions: 5000,
    clicks: 120,
    cost: 40,
    sales: 200,
  },
  {
    marketplace_id: 'ATVPDKIKX0DER',
    campaign_id: 'A00965451UBBNWB1XWAY4',
    name: '2026_MANUAL_emt_notepad',
    state: 'paused',
    daily_budget: null,
    targeting_type: 'manual',
    start_date: '2026-03-01',
    end_date: '2026-12-31',
    impressions: null,
    clicks: null,
    cost: null,
    sales: null,
  },
  {
    marketplace_id: 'ATVPDKIKX0DER',
    campaign_id: 'A00000000ARCHIVED0001',
    name: '2025_OLD_archived_campaign',
    state: 'archived',
    daily_budget: 5,
    targeting_type: 'automatic',
    start_date: '2025-01-10',
    end_date: '2025-12-31',
    impressions: 100,
    clicks: 2,
    cost: 2,
    sales: 0,
  },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  applyCampaignChangeMock.mockReset();
  applyCampaignChangeMock.mockResolvedValue(undefined);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

async function renderTable(props: { isOwner?: boolean } = {}) {
  await act(async () => {
    root.render(
      <AdsTable
        rows={sampleRows}
        acosTarget={0.25}
        isOwner={props.isOwner ?? false}
        lastSynced="2026-12-20T12:00:00.000Z"
      />,
    );
  });
}

describe('AdsTable (Seller Central UX)', () => {
  it('defaults to "All but archived", renders metadata columns, and reveals archived when filter is removed', async () => {
    await renderTable();

    expect(container.textContent).toContain('Active status: All but archived');
    expect(container.textContent).toContain('2026_DISCOVER_AUTO_pediatrics_tall');
    expect(container.textContent).toContain('A09298402KOCW8B032N1Z');
    expect(container.textContent).toContain('Automatic Targeting');
    expect(container.textContent).toContain('Apr 11, 2026');
    const campaignRow = Array.from(container.querySelectorAll('tbody tr')).find(
      (row) => row.textContent?.includes('A09298402KOCW8B032N1Z'),
    );
    expect(campaignRow?.querySelector('[title="Campaign end date unavailable"]')?.textContent).toBe('Unknown');
    expect(container.textContent).toContain('Dec 31, 2026');
    expect(container.textContent).toContain('$10.00 - daily');
    expect(container.textContent).toContain('Total: 2');
    expect(container.textContent).not.toContain('2025_OLD_archived_campaign');

    const removeChip = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove Active status filter"]',
    );
    expect(removeChip).not.toBeNull();

    await act(async () => {
      removeChip!.click();
    });

    expect(container.textContent).toContain('2025_OLD_archived_campaign');
    expect(container.textContent).toContain('Total: 3');
  });

  it('shows the sync timestamp in UTC', async () => {
    await renderTable();

    expect(container.textContent).toMatch(/Synced Dec 20, 12:00\sPM UTC/);
  });

  it('filters campaigns by name or campaign ID via the search box', async () => {
    await renderTable();

    const searchInput = container.querySelector<HTMLInputElement>(
      'input[aria-label="Search campaigns by name or ID"]',
    );
    expect(searchInput).not.toBeNull();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(searchInput, 'UBBNWB1XWAY4');
      searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(container.textContent).toContain('2026_MANUAL_emt_notepad');
    expect(container.textContent).not.toContain('2026_DISCOVER_AUTO_pediatrics_tall');
    expect(container.textContent).toContain('Total: 1');
  });

  it('toggles optional columns like Impressions via the Columns picker', async () => {
    await renderTable();

    expect(container.textContent).not.toContain('5,000');

    const columnsBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Columns'),
    );
    expect(columnsBtn).toBeDefined();

    await act(async () => {
      columnsBtn!.click();
    });

    const impressionsCheckbox = Array.from(
      container.querySelectorAll<HTMLLabelElement>('label'),
    )
      .find((l) => l.textContent?.trim() === 'Impressions')
      ?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(impressionsCheckbox).toBeDefined();

    await act(async () => {
      impressionsCheckbox!.click();
    });

    expect(container.textContent).toContain('5,000');
  });

  it('requires explicit two-step confirmation before an owner pauses a campaign', async () => {
    await renderTable({ isOwner: true });

    const toggle = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Pause 2026_DISCOVER_AUTO_pediatrics_tall"]',
    );
    expect(toggle).not.toBeNull();
    expect(toggle!.disabled).toBe(false);

    // First click arms confirmation; must NOT call server action yet.
    await act(async () => {
      toggle!.click();
    });
    expect(applyCampaignChangeMock).not.toHaveBeenCalled();

    const confirmBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Confirm pause',
    );
    expect(confirmBtn).toBeDefined();

    // Second click executes the audited write.
    await act(async () => {
      confirmBtn!.click();
    });

    expect(applyCampaignChangeMock).toHaveBeenCalledTimes(1);
    expect(applyCampaignChangeMock).toHaveBeenCalledWith({
      campaignId: 'A09298402KOCW8B032N1Z',
      marketplaceId: 'ATVPDKIKX0DER',
      kind: 'pause',
    });
  });

  it('disables pause toggle for non-owners (staff)', async () => {
    await renderTable({ isOwner: false });

    const toggle = container.querySelector<HTMLButtonElement>(
      'button[role="switch"]',
    );
    expect(toggle).not.toBeNull();
    expect(toggle!.disabled).toBe(true);
  });

  it('drops hidden selected rows from Export count when search filters them out', async () => {
    await renderTable();

    const selectFirst = container.querySelector<HTMLInputElement>(
      'input[aria-label="Select 2026_DISCOVER_AUTO_pediatrics_tall"]',
    );
    expect(selectFirst).not.toBeNull();

    await act(async () => {
      selectFirst!.click();
    });
    expect(container.textContent).toContain('Export (1)');

    const searchInput = container.querySelector<HTMLInputElement>(
      'input[aria-label="Search campaigns by name or ID"]',
    );
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(searchInput, 'UBBNWB1XWAY4');
      searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Selected row is filtered out, so Export falls back to uncounted visible export.
    expect(container.textContent).not.toContain('Export (1)');
    expect(container.textContent).not.toContain('(1 selected)');
  });
});
