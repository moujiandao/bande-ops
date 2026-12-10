// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
vi.mock('../actions', () => ({ saveEconomics: async (_state: unknown, form: FormData) => ({ error: null, saved: true, version: Number(form.get('version')) + 1 }) }));
import { EconomicsForm } from './economics-form';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
it('keeps the form version tied to its saved inputs when server props change', async () => {
  const node = document.createElement('div'); document.body.append(node);
  const root = createRoot(node);
  const initial = { price_cents: 2500, landed_cost_cents: 500, amazon_fees_cents: 750, other_cost_cents: 0 };
  await act(async () => root.render(<EconomicsForm sku="SKU" initial={initial} version={1} />));
  await act(async () => { node.querySelector('form')!.requestSubmit(); });
  expect(node.querySelector<HTMLInputElement>('[name=version]')!.value).toBe('2');
  await act(async () => root.render(<EconomicsForm sku="SKU" initial={{ ...initial, price_cents: 3000 }} version={3} />));
  expect(node.querySelector<HTMLInputElement>('[name=version]')!.value).toBe('2');
  expect(node.querySelector<HTMLInputElement>('[name=price]')!.value).toBe('25.00');
  await act(async () => root.unmount()); node.remove();
});
