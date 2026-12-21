// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const auth = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/guard', () => ({ requireUser: auth }));
import { TargetTable } from './target-table';
import { loadTargets } from './action';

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
