'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import type { DraftDefaults } from '@/lib/ads/draft-defaults';
import type { CampaignDraft, DraftTarget, Targeting } from '@/lib/ads/drafts';
import { DEFAULT_DRAFT_TEMPLATE, MAX_DRAFT_DESCRIPTOR_LENGTH, draftName, needsDraftDescriptor } from '@/lib/ads/naming';
import { checkCampaignName, saveDraft, type CampaignNameCheck } from '../actions';
import { SearchTermEvidence } from '../../search-term-evidence';
import { searchTermSourceLabels, type SearchTermCandidate } from '@/lib/ads/search-term-observations';
import { TargetEvidence } from '../../target-evidence';

export function DraftForm({ draft, id, initialSku, initialTargeting, campaignTemplate, groupTemplate, defaults = null }: {
  draft: CampaignDraft | null; id: string; initialSku: string; initialTargeting: Targeting; campaignTemplate: string | null; groupTemplate: string | null; defaults?: DraftDefaults | null;
}) {
  const [state, action, pending] = useActionState(saveDraft, { error: null });
  const [sku, setSku] = useState(initialSku);
  const [budget, setBudget] = useState(String(draft ? (draft.daily_budget ?? '') : (defaults?.daily_budget ?? '')));
  const [bid, setBid] = useState(String(draft ? (draft.default_bid ?? '') : (defaults?.default_bid ?? '')));
  const [strategy, setStrategy] = useState(draft ? (draft.bidding_strategy ?? '') : (defaults?.bidding_strategy ?? ''));
  const [targetRows, setTargetRows] = useState<DraftTarget[]>(draft?.targets ?? []);
  const [targets, setTargets] = useState(draft?.target_notes ?? '');
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [evidenceStart, setEvidenceStart] = useState(draft?.evidence_start ?? '');
  const [evidenceEnd, setEvidenceEnd] = useState(draft?.evidence_end ?? '');
  const [targeting, setTargeting] = useState<Targeting>(initialTargeting);
  const [descriptor, setDescriptor] = useState(draft?.name_descriptor ?? '');
  const requiresDescriptor = needsDraftDescriptor(campaignTemplate, groupTemplate);
  const formRef = useRef<HTMLFormElement>(null);
  const targetingRef = useRef<HTMLSelectElement>(null);
  const strategyRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (state.error) {
      if (targetingRef.current) targetingRef.current.value = targeting;
      if (strategyRef.current) strategyRef.current.value = strategy;
      formRef.current?.querySelectorAll<HTMLSelectElement>('[data-target-index]').forEach((select) => {
        const index = Number(select.dataset.targetIndex);
        if (targetRows[index]) select.value = targetRows[index].type;
      });
    }
  });
  const [campaign, setCampaign] = useState(draft?.campaign_name ?? draftName(campaignTemplate ?? DEFAULT_DRAFT_TEMPLATE, initialSku, initialTargeting));
  const [nameCheck, setNameCheck] = useState<{ draftId: string; name: string; result: CampaignNameCheck } | null>(null);
  const [checkingName, setCheckingName] = useState(false);
  const [group, setGroup] = useState(draft?.ad_group_name ?? draftName(groupTemplate ?? DEFAULT_DRAFT_TEMPLATE, initialSku, initialTargeting));
  const input = 'rounded-md border border-border bg-panel px-3 py-2 text-sm text-foreground';
  const label = 'flex flex-col gap-1 text-sm font-medium';
  const checkedName = campaign.trim();
  const currentCheck = nameCheck?.name === checkedName && nameCheck.draftId === id ? nameCheck : null;

  async function reviewCampaignName() {
    setCheckingName(true);
    setNameCheck(null);
    try {
      setNameCheck({ draftId: id, name: checkedName, result: await checkCampaignName(checkedName, id) });
    } catch {
      setNameCheck({ draftId: id, name: checkedName, result: null });
    } finally {
      setCheckingName(false);
    }
  }

  function updateGeneratedNames(nextSku: string, nextMode: Targeting, nextDescriptor: string) {
    if (campaignTemplate && campaign === draftName(campaignTemplate, sku, targeting, descriptor)) {
      setCampaign(draftName(campaignTemplate, nextSku, nextMode, nextDescriptor));
    }
    if (groupTemplate && group === draftName(groupTemplate, sku, targeting, descriptor)) {
      setGroup(draftName(groupTemplate, nextSku, nextMode, nextDescriptor));
    }
  }

  function changeTargeting(next: Targeting) {
    updateGeneratedNames(sku, next, descriptor);
    setTargeting(next);
  }

  function changeSku(next: string) {
    updateGeneratedNames(next, targeting, descriptor);
    setSku(next);
  }

  function changeDescriptor(next: string) {
    updateGeneratedNames(sku, targeting, next);
    setDescriptor(next);
  }

  function withSearchTermNote(candidate: SearchTermCandidate) {
    const kind = candidate.target.type === 'asin' ? 'product placement' : 'search term';
    const source = `${searchTermSourceLabels[candidate.source]} ${kind} “${candidate.target.value}”, ad group ${candidate.adGroupId}, ${candidate.startDate} to ${candidate.endDate}.`;
    return notes.split('\n').includes(source) ? notes : [notes, source].filter(Boolean).join('\n');
  }

  function canAddSearchTerm(candidate: SearchTermCandidate) {
    return targeting === 'manual' && targetRows.length < 50 && withSearchTermNote(candidate).length <= 5000 &&
      !targetRows.some(target => target.type === candidate.target.type &&
        target.value.trim().toLowerCase() === candidate.target.value.toLowerCase());
  }

  function addSearchTerm(candidate: SearchTermCandidate) {
    if (!canAddSearchTerm(candidate)) return;
    setTargetRows([...targetRows, candidate.target]);
    setNotes(withSearchTermNote(candidate));
  }

  return <form ref={formRef} action={action} className="flex flex-col gap-4 rounded-panel border border-border bg-panel p-5">
    <input type="hidden" name="targets" value={JSON.stringify(targetRows)} />
    <input type="hidden" name="campaign_template" value={campaignTemplate ?? ""} /><input type="hidden" name="ad_group_template" value={groupTemplate ?? ""} />
    <input type="hidden" name="id" value={id} /><input type="hidden" name="version" value={draft?.version ?? 0} />
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    <label className={label}>SKU<input className={input} name="sku" required maxLength={200} value={sku} onChange={(event) => changeSku(event.target.value)} /></label>
    <label className={label}>Targeting<select ref={targetingRef} className={input} name="targeting" value={targeting} onChange={(event) => changeTargeting(event.target.value as Targeting)}><option value="automatic">Automatic</option><option value="manual">Manual</option></select></label>
    {requiresDescriptor && <label className={label}>Name descriptor<input className={input} name="name_descriptor" required maxLength={MAX_DRAFT_DESCRIPTOR_LENGTH} value={descriptor} onChange={(event) => changeDescriptor(event.target.value)} /></label>}
    <label className={label}>Campaign name<input className={input} name="campaign_name" required maxLength={255} value={campaign} onChange={(event) => setCampaign(event.target.value)} /></label>
    <div className="flex flex-col items-start gap-1 text-xs">
      <button type="button" className="underline disabled:opacity-50" onClick={reviewCampaignName} disabled={checkingName || !checkedName || checkedName.length > 255}>
        {checkingName ? 'Checking name…' : 'Check campaign name'}
      </button>
      <p className="text-muted">Checks exact matches in saved drafts and the synced campaign list.</p>
      {currentCheck && <ul role="status" className="space-y-1 text-muted">
        {currentCheck.result?.campaign === true && <li>A synced campaign already uses this name.</li>}
        {currentCheck.result?.draft === true && <li>Another saved draft already uses this name.</li>}
        {currentCheck.result?.campaign === false && currentCheck.result.draft === false && <li>No exact match in the current saved data.</li>}
        {(currentCheck.result?.campaign == null || currentCheck.result?.draft == null) && <li>Could not check all saved data. Try again.</li>}
      </ul>}
    </div>
    <label className={label}>Ad group name<input className={input} name="ad_group_name" required maxLength={255} value={group} onChange={(event) => setGroup(event.target.value)} /></label>
    {(campaign.length > 255 || group.length > 255) && <p role="alert" className="text-sm text-red-700">Shorten the generated campaign or ad group name to 255 characters before saving.</p>}
    <label className={label}>Bidding strategy<select ref={strategyRef} className={input} name="bidding_strategy" value={strategy} onChange={(event) => setStrategy(event.target.value)}><option value="">Choose later</option><option value="dynamic-down-only">Dynamic bids, down only</option><option value="dynamic-up-and-down">Dynamic bids, up and down</option><option value="fixed">Fixed bids</option></select></label>
    <fieldset className="flex min-w-0 flex-col gap-2 border border-border p-3"><legend className="text-sm font-medium">Manual targets</legend>
      <p className="text-xs text-muted">Add keywords by match type or product ASINs. Targets are saved in the draft for review.</p>
      {targetRows.map((target, index) => <div className="flex min-w-0 flex-wrap gap-2" key={index}>
        <select data-target-index={index} aria-label={`Target type ${index + 1}`} className={input} value={target.type} onChange={event => setTargetRows(rows => rows.map((row, i) => i === index ? { ...row, type: event.target.value as DraftTarget['type'] } : row))}><option value="exact">Exact keyword</option><option value="phrase">Phrase keyword</option><option value="broad">Broad keyword</option><option value="asin">Product ASIN</option></select>
        <input aria-label={`Target value ${index + 1}`} className={`${input} min-w-0 max-w-full`} maxLength={200} value={target.value} onChange={event => setTargetRows(rows => rows.map((row, i) => i === index ? { ...row, value: event.target.value } : row))} />
        <button type="button" className="underline text-sm" onClick={() => setTargetRows(rows => rows.filter((_, i) => i !== index))}>Remove target {index + 1}</button>
      </div>)}
      <button type="button" disabled={targetRows.length >= 50} className="self-start underline text-sm disabled:opacity-50" onClick={() => setTargetRows(rows => [...rows, { type: 'exact', value: '' }])}>Add target</button>
      <TargetEvidence key={`target-${sku}`} sku={sku} />
      {targeting === 'manual' && <SearchTermEvidence key={`search-${sku}`} sku={sku} add={addSearchTerm} canAdd={canAddSearchTerm} />}
    </fieldset>
    <label className={label}>Keyword or product target notes<textarea className={input} name="target_notes" maxLength={5000} rows={3} value={targets} onChange={(event) => setTargets(event.target.value)} /></label>
    <label className={label}>Daily budget ($)<input className={input} name="daily_budget" type="number" min="0.01" max="1000000" step="0.01" value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
    <label className={label}>Default bid ($)<input className={input} name="default_bid" type="number" min="0.01" max="1000000" step="0.01" value={bid} onChange={(event) => setBid(event.target.value)} /></label>
    <label className={label}>Rationale and evidence source<textarea className={input} name="notes" maxLength={5000} rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
    <p className="text-xs text-muted">Optional: record the dates covered by the evidence you used. These dates are entered by you and are not verified against an Ads report.</p>
    <label className={label}>Evidence start date<input className={input} name="evidence_start" type="date" value={evidenceStart} onChange={(event) => setEvidenceStart(event.target.value)} /></label>
    <label className={label}>Evidence end date<input className={input} name="evidence_end" type="date" value={evidenceEnd} onChange={(event) => setEvidenceEnd(event.target.value)} /></label>
    {draft && <p className="text-xs text-muted">Last saved {new Date(draft.updated_at).toLocaleString('en-US')}.</p>}
    <button disabled={pending || campaign.length > 255 || group.length > 255} className="self-start rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground disabled:opacity-50" type="submit">{pending ? 'Saving…' : 'Save draft'}</button>
  </form>;
}
