// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../actions', () => ({ saveDraft: async () => ({ error: 'This draft changed. Copy your edits.' }) }));
import { DraftForm } from './draft-form';
import type { CampaignDraft } from '@/lib/ads/drafts';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function setInput(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('draft form', () => {
  it('updates generated names and preserves edits when save reports a conflict', async () => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<DraftForm draft={null} id="7028d254-f4a2-4e62-af4a-79eff809128e" initialSku="" initialTargeting="automatic" campaignTemplate="{sku} - {targeting}" groupTemplate="{sku} - {targeting}" />));
    const sku = container.querySelector<HTMLInputElement>('[name=sku]')!;
    const campaign = container.querySelector<HTMLInputElement>('[name=campaign_name]')!;
    const notes = container.querySelector<HTMLTextAreaElement>('[name=notes]')!;
    await act(async () => { setInput(sku, 'SKU-1'); setInput(notes, 'Keep this'); });
    expect(campaign.value).toBe('SKU-1 - automatic');
    const targeting = container.querySelector<HTMLSelectElement>('[name=targeting]')!;
    await act(async () => { targeting.value = 'manual'; targeting.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(campaign.value).toBe('SKU-1 - manual');
    await act(async () => { container.querySelector('form')!.requestSubmit(); });
    expect(container.querySelector('[role=alert]')?.textContent).toContain('changed');
    expect(sku.value).toBe('SKU-1');
    expect(notes.value).toBe('Keep this');
    expect(campaign.value).toBe('SKU-1 - manual');
    await act(async () => root.unmount()); container.remove();
  });
  it.each([
    ['saved custom template', 'Ad {targeting}: {sku}', 'Ad manual: SKU-1', 'Ad automatic: SKU-2'],
    ['legacy without template', null, 'Old name', 'Old name'],
  ])('updates reopened names using %s', async (_label, template, existing, expected) => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    const draft: CampaignDraft = { id: '7028d254-f4a2-4e62-af4a-79eff809128e', marketplace_id: 'US', sku: 'SKU-1', targeting: 'manual', campaign_name: existing, ad_group_name: existing, daily_budget: null, default_bid: null, notes: '', version: 1, updated_at: '2026-01-01T00:00:00Z', campaign_template: template, ad_group_template: template };
    await act(async () => root.render(<DraftForm draft={draft} id={draft.id} initialSku={draft.sku} initialTargeting={draft.targeting} campaignTemplate={draft.campaign_template} groupTemplate={draft.ad_group_template} />));
    await act(async () => setInput(container.querySelector<HTMLInputElement>('[name=sku]')!, 'SKU-2'));
    const targeting = container.querySelector<HTMLSelectElement>('[name=targeting]')!;
    await act(async () => { targeting.value = 'automatic'; targeting.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(container.querySelector<HTMLInputElement>('[name=campaign_name]')!.value).toBe(expected);
    await act(async () => root.unmount()); container.remove();
  });

});
