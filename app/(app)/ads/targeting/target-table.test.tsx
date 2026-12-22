// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const auth = vi.hoisted(() => vi.fn());
const owner = vi.hoisted(() => vi.fn());
const admin = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/guard', () => ({ requireUser: auth, requireOwner: owner }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: admin }));
import { TargetTable } from './target-table';
import { applyBids, heldBids, loadTargets, reconcileBids } from './action';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('checks authentication even for fake mode and does not leak configuration errors', async () => {
  vi.stubEnv('AMAZON_USE_FAKE', 'true');
  auth.mockRejectedValueOnce(new Error('unauthenticated'));
  await expect(loadTargets(false)).rejects.toThrow('unauthenticated');
  vi.stubEnv('AMAZON_USE_FAKE', 'false');
  vi.stubEnv('ADS_USE_SANDBOX', 'false');
  vi.stubEnv('ADS_TARGETING_REPORTS', 'private-invalid-config');
  await expect(loadTargets(false)).resolves.toBeNull();
});

it('loads fake data through the action, previews exact bids together and clears selection on reload', async () => {
  vi.stubEnv('AMAZON_USE_FAKE', 'true');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  auth.mockResolvedValue({ role: 'staff' });
  admin.mockReturnValue({ from: () => ({ select: () => ({ data: [] }) }) });
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<TargetTable />));
    expect(auth).not.toHaveBeenCalled();
    await act(async () => container.querySelector('button')!.click());
    expect(auth).toHaveBeenCalledOnce();
    const boxes = container.querySelectorAll('input');
    expect([...boxes].map(box => box.disabled)).toEqual([false, false, true, true]);
    await act(async () => boxes[0].click());
    await act(async () => boxes[1].click());
    const preview = container.querySelector('[aria-label="Selected bids"]')!;
    const rows = preview.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    for (const text of ['Discovery', 'Group 1', 'Close match', '100', '$0.95', '$0.62', 'Ad group default']) {
      expect(rows[0].textContent).toContain(text);
    }
    for (const text of ['Notebook sales', 'Group 2', 'Pocket notebook', '101', '$0.95', '$1.14']) {
      expect(rows[1].textContent).toContain(text);
    }
    await act(async () => container.querySelectorAll('button')[1].click());
    expect(container.querySelector('[aria-label="Selected bids"]')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
  }
});

it('rejects staff on every privileged endpoint before database access', async () => {
  owner.mockRejectedValue(Error('Forbidden'));
  for (const action of [heldBids, () => applyBids('x', []), () => reconcileBids('x')]) {
    await expect(action()).rejects.toThrow('Forbidden');
  }
  expect(admin).not.toHaveBeenCalled();
});

it('confirms once, commits intent before fake mutation and reloads explicit cents', async () => {
  vi.stubEnv('AMAZON_USE_FAKE', 'true');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValue(true));
  const user = { id: 'u', role: 'owner', email: 'owner@example.test' };
  owner.mockResolvedValue(user);
  auth.mockResolvedValue(user);
  const events: string[] = [];
  let saved: unknown[] = [];
  const query = {
    select: () => query, insert: () => query, update: () => query, eq: () => query, is: () => ({ data: [] }),
    single: () => ({ data: { id: 'batch', extended: false } }),
    get data() { return saved; },
    upsert: (rows: unknown[]) => ({ abortSignal: () => { events.push('write'); saved = rows; return {}; } }),
  };
  const rpc = vi.fn((_, args) => { events.push(args.p_phase); return { data: true }; });
  admin.mockReturnValue({ from: () => query, rpc });
  const container = document.createElement('div');
  const root = createRoot(container);
  const click = (label: string) => act(async () => {
    [...container.querySelectorAll('button')].find(b => b.textContent?.includes(label))!.click();
  });
  try {
    await act(async () => root.render(<TargetTable owner />));
    await click('Load targets');
    await act(async () => container.querySelector('input')!.click());
    await click('Confirm');
    expect(events).toEqual([]);
    await click('Confirm');
    expect(events).toEqual(['intent', 'write', 'outcome']);
    expect(saved).toEqual([{ key: '1:10:100', cents: 62 }]);
    expect(container.textContent).toContain('success · Current $0.62');
    await click('Load targets');
    expect(container.textContent).not.toContain('Ad group default');
    await expect(applyBids('batch', rpc.mock.calls[0][1].p_rows)).rejects.toThrow('Stale');
    expect(events).toHaveLength(3);
    rpc.mockReturnValueOnce({ data: true }).mockReturnValueOnce({ data: false });
    const result = await applyBids('next', [{ key: '2:11:101', kind: 'Keyword', before: 95, after: 114, inherited: false }]);
    expect(result[0].status).toContain('Audit unverified');
  } finally {
    await act(async () => root.unmount());
  }
});

it('stops on failed intent, holds lost writes, and reconciles by read only', async () => {
  vi.stubEnv('AMAZON_USE_FAKE', 'true');
  owner.mockResolvedValue({ role: 'owner', id: 'u', email: 'owner@example.test' });
  const choice = { key: '1:10:100', kind: 'Automatic' as const, before: 95, inherited: true, after: 62 };
  const rpc = vi.fn().mockResolvedValueOnce({ error: 'blocked' }).mockResolvedValue({ data: true });
  const upsert = vi.fn(() => ({ abortSignal: () => Promise.reject(Error('lost')) }));
  const query = {
    select: () => query, eq: () => query, single: () => ({ data: { extended: false } }), upsert,
    data: [], is: () => ({ data: [{ batch: 'b', choice, result: { status: 'unknown' } }] }),
  };
  admin.mockReturnValue({ from: () => query, rpc });
  await expect(applyBids('b', [choice])).rejects.toThrow('Audit');
  expect(upsert).not.toHaveBeenCalled();
  expect(await applyBids('b', [choice])).toMatchObject([{ actual: 95, status: 'unknown' }]);
  expect(await reconcileBids('b')).toMatchObject([{ actual: 95, status: 'reconciled' }]);
  expect(upsert).toHaveBeenCalledOnce();
  expect(rpc.mock.calls.map(call => call[1].p_phase)).toEqual(['intent', 'intent', 'outcome', 'reconcile']);
});
