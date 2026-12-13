// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ checkCampaignName: vi.fn(), readProductSearchTerms: vi.fn() }));
vi.mock('../../search-term-action', () => ({ readProductSearchTerms: mocks.readProductSearchTerms }));
vi.mock('../../target-evidence-action', () => ({ readTargetEvidence: vi.fn() }));
vi.mock('../actions', () => ({
  checkCampaignName: mocks.checkCampaignName,
  saveDraft: async () => ({ error: 'This draft changed. Copy your edits.' }),
}));
import { DraftForm } from './draft-form';
import type { CampaignDraft } from '@/lib/ads/drafts';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function setInput(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('draft form', () => {
  it('ignores a name result after an edit and reports a partial lookup as unavailable', async () => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    let completeCheck!: (value: { campaign: boolean; draft: null }) => void;
    mocks.checkCampaignName.mockImplementationOnce(() => new Promise(resolve => { completeCheck = resolve; }));
    mocks.checkCampaignName.mockResolvedValueOnce({ campaign: true, draft: null });
    await act(async () => root.render(<DraftForm draft={null} id="7028d254-f4a2-4e62-af4a-79eff809128e" initialSku="SKU" initialTargeting="automatic" campaignTemplate="{sku} {targeting}" groupTemplate="{sku} {targeting}" />));
    const button = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Check campaign name')!;
    await act(async () => button.click());
    await act(async () => setInput(container.querySelector<HTMLInputElement>('[name=campaign_name]')!, 'New name'));
    await act(async () => completeCheck({ campaign: true, draft: null }));
    expect(container.querySelector('[role=status]')).toBeNull();
    await act(async () => button.click());
    expect(container.querySelector('[role=status]')?.textContent).toContain('already uses this name');
    expect(container.querySelector('[role=status]')?.textContent).toContain('Could not check all saved data');
    expect(container.querySelector('[role=status]')?.textContent).not.toContain('No exact match');
    await act(async () => root.unmount()); container.remove();
  });

  it('reopens a stored name descriptor and updates only names still generated from the template', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const template = '{sku} - {targeting} - {descriptor}';
    const draft: CampaignDraft = {
      id: '7028d254-f4a2-4e62-af4a-79eff809128e', marketplace_id: 'US', sku: 'SKU', targeting: 'manual',
      campaign_name: 'SKU - manual - Brand', ad_group_name: 'Custom group', name_descriptor: 'Brand',
      daily_budget: null, default_bid: null, notes: '', evidence_start: null, evidence_end: null,
      bidding_strategy: null, target_notes: '', targets: [], version: 1, updated_at: '2026-01-01T00:00:00Z',
      campaign_template: template, ad_group_template: template,
    };
    await act(async () => root.render(<DraftForm draft={draft} id={draft.id} initialSku={draft.sku} initialTargeting={draft.targeting} campaignTemplate={template} groupTemplate={template} />));
    const descriptor = container.querySelector<HTMLInputElement>('[name=name_descriptor]')!;
    const campaign = container.querySelector<HTMLInputElement>('[name=campaign_name]')!;
    const group = container.querySelector<HTMLInputElement>('[name=ad_group_name]')!;
    expect(descriptor.value).toBe('Brand');
    expect(descriptor.required).toBe(true);
    await act(async () => setInput(descriptor, 'Placement'));
    expect(campaign.value).toBe('SKU - manual - Placement');
    expect(group.value).toBe('Custom group');
    await act(async () => root.unmount());
    container.remove();
  });

  it('reopens evidence dates and preserves edits after a failed save', async () => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    const draft: CampaignDraft = { id: '7028d254-f4a2-4e62-af4a-79eff809128e', marketplace_id: 'US', sku: 'SKU', targeting: 'manual', campaign_name: 'Saved', ad_group_name: 'Saved', daily_budget: null, default_bid: null, notes: 'Source', evidence_start: '2026-01-01', evidence_end: '2026-01-31', bidding_strategy: null, target_notes: '', targets: [], version: 1, updated_at: '2026-01-01T00:00:00Z', name_descriptor: null, campaign_template: null, ad_group_template: null };
    await act(async () => root.render(<DraftForm draft={draft} id={draft.id} initialSku={draft.sku} initialTargeting={draft.targeting} campaignTemplate={null} groupTemplate={null} />));
    const start = container.querySelector<HTMLInputElement>('[name=evidence_start]')!;
    const end = container.querySelector<HTMLInputElement>('[name=evidence_end]')!;
    expect(start.value).toBe('2026-01-01'); expect(end.value).toBe('2026-01-31');
    await act(async () => { setInput(end, '2026-02-01'); container.querySelector('form')!.requestSubmit(); });
    expect(container.querySelector('[role=alert]')?.textContent).toContain('changed');
    expect(start.value).toBe('2026-01-01'); expect(end.value).toBe('2026-02-01');
    await act(async () => root.unmount()); container.remove();
  });
  it('updates generated names and preserves edits when save reports a conflict', async () => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<DraftForm draft={null} id="7028d254-f4a2-4e62-af4a-79eff809128e" initialSku="" initialTargeting="automatic" campaignTemplate="{sku} - {targeting}" groupTemplate="{sku} - {targeting}" />));
    const sku = container.querySelector<HTMLInputElement>('[name=sku]')!;
    const campaign = container.querySelector<HTMLInputElement>('[name=campaign_name]')!;
    const notes = container.querySelector<HTMLTextAreaElement>('[name=notes]')!;
    const targets = container.querySelector<HTMLTextAreaElement>('[name=target_notes]')!;
    const strategy = container.querySelector<HTMLSelectElement>('[name=bidding_strategy]')!;
    await act(async () => { setInput(sku, 'SKU-1'); setInput(notes, 'Keep this'); setInput(targets, 'Keep target'); strategy.value = 'fixed'; strategy.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(campaign.value).toBe('SKU-1 - automatic');
    const targeting = container.querySelector<HTMLSelectElement>('[name=targeting]')!;
    await act(async () => { targeting.value = 'manual'; targeting.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(campaign.value).toBe('SKU-1 - manual');
    await act(async () => { container.querySelector('form')!.requestSubmit(); });
    expect(container.querySelector('[role=alert]')?.textContent).toContain('changed');
    expect(sku.value).toBe('SKU-1');
    expect(notes.value).toBe('Keep this');
    expect(targets.value).toBe('Keep target');
    expect(strategy.value).toBe('fixed');
    await act(async () => { container.querySelector('form')!.requestSubmit(); });
    expect(strategy.value).toBe('fixed');
    expect(targeting.value).toBe('manual');
    expect(campaign.value).toBe('SKU-1 - manual');
    await act(async () => root.unmount()); container.remove();
  });
  it.each([
    ['saved custom template', 'Ad {targeting}: {sku}', 'Ad manual: SKU-1', 'Ad automatic: SKU-2'],
    ['legacy without template', null, 'Old name', 'Old name'],
  ])('updates reopened names using %s', async (_label, template, existing, expected) => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    const draft: CampaignDraft = { id: '7028d254-f4a2-4e62-af4a-79eff809128e', marketplace_id: 'US', sku: 'SKU-1', targeting: 'manual', campaign_name: existing, ad_group_name: existing, daily_budget: null, default_bid: null, notes: '', evidence_start: null, evidence_end: null, bidding_strategy: 'fixed', target_notes: 'saved target', targets: [], version: 1, updated_at: '2026-01-01T00:00:00Z', name_descriptor: null, campaign_template: template, ad_group_template: template };
    await act(async () => root.render(<DraftForm draft={draft} id={draft.id} initialSku={draft.sku} initialTargeting={draft.targeting} campaignTemplate={draft.campaign_template} groupTemplate={draft.ad_group_template} />));
    expect(container.querySelector<HTMLSelectElement>('[name=bidding_strategy]')!.value).toBe('fixed');
    expect(container.querySelector<HTMLTextAreaElement>('[name=target_notes]')!.value).toBe('saved target');
    await act(async () => setInput(container.querySelector<HTMLInputElement>('[name=sku]')!, 'SKU-2'));
    const targeting = container.querySelector<HTMLSelectElement>('[name=targeting]')!;
    await act(async () => { targeting.value = 'automatic'; targeting.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(container.querySelector<HTMLInputElement>('[name=campaign_name]')!.value).toBe(expected);
    await act(async () => root.unmount()); container.remove();
  });

  it('prefills new drafts without overwriting values on existing drafts', async () => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    const defaults = { bidding_strategy: 'fixed', daily_budget: 25, default_bid: 0.7 };
    await act(async () => root.render(<DraftForm draft={null} id="7028d254-f4a2-4e62-af4a-79eff809128e" initialSku="SKU" initialTargeting="automatic" campaignTemplate="{sku} {targeting}" groupTemplate="{sku} {targeting}" defaults={defaults} />));
    expect(container.querySelector<HTMLInputElement>('[name=daily_budget]')!.value).toBe('25');
    expect(container.querySelector<HTMLSelectElement>('[name=bidding_strategy]')!.value).toBe('fixed');
    await act(async () => root.unmount()); container.remove();
    const oldContainer = document.createElement('div'); document.body.append(oldContainer);
    const oldRoot = createRoot(oldContainer);
    const draft: CampaignDraft = { id: '7028d254-f4a2-4e62-af4a-79eff809128e', marketplace_id: 'US', sku: 'SKU', targeting: 'manual', campaign_name: 'Saved', ad_group_name: 'Saved', daily_budget: null, default_bid: 1, notes: '', evidence_start: null, evidence_end: null, bidding_strategy: null, target_notes: '', targets: [], version: 1, updated_at: '2026-01-01T00:00:00Z', name_descriptor: null, campaign_template: null, ad_group_template: null };
    await act(async () => oldRoot.render(<DraftForm draft={draft} id={draft.id} initialSku={draft.sku} initialTargeting={draft.targeting} campaignTemplate={null} groupTemplate={null} defaults={defaults} />));
    expect(oldContainer.querySelector<HTMLInputElement>('[name=daily_budget]')!.value).toBe('');
    expect(oldContainer.querySelector<HTMLInputElement>('[name=default_bid]')!.value).toBe('1');
    expect(oldContainer.querySelector<HTMLSelectElement>('[name=bidding_strategy]')!.value).toBe('');
    await act(async () => oldRoot.unmount()); oldContainer.remove();
  });

  it('preserves a saved target type and value after repeated errors', async () => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    const draft: CampaignDraft = { id: '7028d254-f4a2-4e62-af4a-79eff809128e', marketplace_id: 'US', sku: 'SKU', targeting: 'manual', campaign_name: 'Saved', ad_group_name: 'Saved', daily_budget: null, default_bid: null, notes: '', evidence_start: null, evidence_end: null, bidding_strategy: null, target_notes: '', targets: [{ type: 'phrase', value: 'notes' }], version: 1, updated_at: '2026-01-01T00:00:00Z', name_descriptor: null, campaign_template: null, ad_group_template: null };
    await act(async () => root.render(<DraftForm draft={draft} id={draft.id} initialSku={draft.sku} initialTargeting={draft.targeting} campaignTemplate={null} groupTemplate={null} />));
    const type = container.querySelector<HTMLSelectElement>('[aria-label="Target type 1"]')!;
    const value = container.querySelector<HTMLInputElement>('[aria-label="Target value 1"]')!;
    expect(type.value).toBe('phrase'); expect(value.value).toBe('notes');
    for (let i = 0; i < 2; i++) {
      await act(async () => { container.querySelector('form')!.requestSubmit(); });
      expect(type.value).toBe('phrase'); expect(value.value).toBe('notes');
      expect(JSON.parse(container.querySelector<HTMLInputElement>('[name=targets]')!.value)).toEqual([{ type: 'phrase', value: 'notes' }]);
    }
    await act(async () => root.unmount()); container.remove();
  });

  it('adds a selected observed term once and records its provenance without overwriting notes', async () => {
    const container = document.createElement('div'); document.body.append(container);
    const root = createRoot(container);
    mocks.readProductSearchTerms.mockResolvedValueOnce({ state: 'ready', candidates: [{
      target: { type: 'exact', value: 'example notebook' }, source: 'ads-console', adGroupId: '456', startDate: '2026-11-15',
      endDate: '2026-11-21', capturedRows: 1, totalRows: 5,
    }] });
    await act(async () => root.render(<DraftForm draft={null} id="7028d254-f4a2-4e62-af4a-79eff809128e" initialSku="SKU" initialTargeting="manual" campaignTemplate="{sku} {targeting}" groupTemplate="{sku} {targeting}" />));
    const notes = container.querySelector<HTMLTextAreaElement>('[name=notes]')!;
    await act(async () => setInput(notes, 'Keep my rationale'));
    const button = (text: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent === text)!;
    await act(async () => button('Review observed search terms').click());
    expect(mocks.readProductSearchTerms).toHaveBeenCalledWith('SKU');
    await act(async () => button('Add example notebook to draft').click());
    expect(JSON.parse(container.querySelector<HTMLInputElement>('[name=targets]')!.value)).toEqual([{ type: 'exact', value: 'example notebook' }]);
    expect(button('Add example notebook to draft').disabled).toBe(true);
    expect(notes.value).toContain('Keep my rationale');
    expect(notes.value).toContain('Ads Console search term “example notebook”, ad group 456, 2026-11-15 to 2026-11-21.');
    await act(async () => root.unmount()); container.remove();
  });

});
