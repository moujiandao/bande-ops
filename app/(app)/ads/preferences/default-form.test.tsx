// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
vi.mock('./default-actions', () => ({ saveDraftDefaults: async () => ({ error: 'Save failed', saved: false }) }));
import { DefaultForm } from './default-form';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
it('preserves selected strategy after repeated save errors', async () => {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<DefaultForm initial={{ bidding_strategy: null, daily_budget: null, default_bid: null }} />));
  const strategy = container.querySelector<HTMLSelectElement>('[name=bidding_strategy]')!;
  await act(async () => { strategy.value = 'fixed'; strategy.dispatchEvent(new Event('change', { bubbles: true })); });
  for (let i = 0; i < 2; i++) {
    await act(async () => { container.querySelector('form')!.requestSubmit(); });
    expect(strategy.value).toBe('fixed');
    expect(container.querySelector('[role=alert]')?.textContent).toContain('failed');
  }
  await act(async () => root.unmount()); container.remove();
});
