import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createClient: vi.fn(), redirect: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
import { checkCampaignName, saveDraft } from './actions';

function form(version: string): FormData {
  const result = new FormData();
  for (const [key, value] of Object.entries({ id: '7028d254-f4a2-4e62-af4a-79eff809128e', version, sku: 'SKU', targeting: 'manual', campaign_name: 'Campaign', ad_group_name: 'Group', daily_budget: '', default_bid: '', notes: '' })) result.set(key, value);
  return result;
}

describe('checkCampaignName', () => {
  const id = '7028d254-f4a2-4e62-af4a-79eff809128e';
  beforeEach(() => { vi.resetAllMocks(); mocks.requireUser.mockResolvedValue({ role: 'staff' }); });

  it('requires authentication before querying saved names', async () => {
    mocks.requireUser.mockRejectedValue(new Error('unauthenticated'));
    await expect(checkCampaignName('Name', id)).rejects.toThrow('unauthenticated');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('scopes exact name matches to the marketplace, excludes the current draft and retains failed reads', async () => {
    function lookup(result: { data: unknown; error: unknown }) {
      return {
        select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue(result),
      };
    }
    const campaigns = lookup({ data: { campaign_id: 'existing' }, error: null });
    const drafts = lookup({ data: null, error: { message: 'read failed' } });
    mocks.createClient.mockResolvedValue({ from: (table: string) => table === 'ads_campaigns' ? campaigns : drafts });
    await expect(checkCampaignName(' Name ', id)).resolves.toEqual({ campaign: true, draft: null });
    expect(campaigns.eq.mock.calls).toEqual([['marketplace_id', 'ATVPDKIKX0DER'], ['name', 'Name']]);
    expect(drafts.eq.mock.calls).toEqual([['marketplace_id', 'ATVPDKIKX0DER'], ['campaign_name', 'Name']]);
    expect(drafts.neq).toHaveBeenCalledWith('id', id);
  });
});

describe('saveDraft', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.requireUser.mockResolvedValue({ role: 'staff' }); });
  it('checks authorization before accessing the database', async () => {
    mocks.requireUser.mockRejectedValue(new Error('unauthenticated'));
    await expect(saveDraft({ error: null }, form('0'))).rejects.toThrow('unauthenticated');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it.each(['owner', 'staff'])('allows an authenticated %s to save a draft', async (role) => {
    mocks.requireUser.mockResolvedValue({ role });
    const write = { select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: { id: '7028d254-f4a2-4e62-af4a-79eff809128e' }, error: null }) };
    write.select.mockReturnValue(write);
    mocks.createClient.mockResolvedValue({ from: () => ({ insert: () => write }) });
    await saveDraft({ error: null }, form('0'));
    expect(mocks.redirect).toHaveBeenCalledWith('/ads/drafts/7028d254-f4a2-4e62-af4a-79eff809128e');
  });
  it('preserves a concurrent edit by reporting the conflict', async () => {
    const query = { eq: vi.fn(), select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) };
    query.eq.mockReturnValue(query); query.select.mockReturnValue(query);
    mocks.createClient.mockResolvedValue({ from: () => ({ update: () => query, select: () => query }) });
    const result = await saveDraft({ error: null }, form('1'));
    expect(result.error).toContain('changed');
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  it.each([
    ['0', { data: null, error: { code: '23505' } }, 1],
    ['1', { data: null, error: null }, 2],
  ])('reconciles a retry of version %s after a lost response', async (version, writeResult, storedVersion) => {
    const write = { eq: vi.fn(), select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue(writeResult) };
    write.eq.mockReturnValue(write); write.select.mockReturnValue(write);
    const read = { eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: {
      sku: 'SKU', targeting: 'manual', campaign_name: 'Campaign', ad_group_name: 'Group',
      daily_budget: null, default_bid: null, notes: '', evidence_start: null, evidence_end: null, bidding_strategy: null, target_notes: '', targets: [], name_descriptor: null, campaign_template: null, ad_group_template: null, version: storedVersion,
    }, error: null }) };
    read.eq.mockReturnValue(read);
    mocks.createClient.mockResolvedValue({ from: () => ({ insert: () => write, update: () => write, select: () => read }) });
    await saveDraft({ error: null }, form(version));
    expect(mocks.redirect).toHaveBeenCalledWith('/ads/drafts/7028d254-f4a2-4e62-af4a-79eff809128e');
  });
  it.each([true, false])('reconciles a retry only when populated target details match (%s)', async (same) => {
    const write = { select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } }) };
    write.select.mockReturnValue(write);
    const read = { eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: {
      sku: 'SKU', targeting: 'manual', campaign_name: 'Campaign', ad_group_name: 'Group', daily_budget: null, default_bid: null,
      notes: '', evidence_start: null, evidence_end: null, bidding_strategy: 'fixed', target_notes: same ? 'exact: term' : 'changed', targets: [], name_descriptor: null, campaign_template: null, ad_group_template: null, version: 1,
    }, error: null }) };
    read.eq.mockReturnValue(read);
    mocks.createClient.mockResolvedValue({ from: () => ({ insert: () => write, select: () => read }) });
    const input = form('0'); input.set('bidding_strategy', 'fixed'); input.set('target_notes', 'exact: term');
    const result = await saveDraft({ error: null }, input);
    if (same) expect(mocks.redirect).toHaveBeenCalled();
    else expect(result.error).toContain('changed');
  });
  it.each([true, false])('reconciles a retry only when the name descriptor matches (%s)', async (same) => {
    const write = { select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } }) };
    write.select.mockReturnValue(write);
    const read = { eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: {
      sku: 'SKU', targeting: 'manual', campaign_name: 'Campaign', ad_group_name: 'Group', daily_budget: null, default_bid: null,
      notes: '', evidence_start: null, evidence_end: null, bidding_strategy: 'fixed', target_notes: 'exact: term', targets: [], name_descriptor: same ? 'brand' : 'changed', campaign_template: '{sku} {targeting} {descriptor}', ad_group_template: null, version: 1,
    }, error: null }) };
    read.eq.mockReturnValue(read);
    mocks.createClient.mockResolvedValue({ from: () => ({ insert: () => write, select: () => read }) });
    const input = form('0'); input.set('bidding_strategy', 'fixed'); input.set('target_notes', 'exact: term');
    input.set('campaign_template', '{sku} {targeting} {descriptor}'); input.set('name_descriptor', 'brand');
    const result = await saveDraft({ error: null }, input);
    if (same) expect(mocks.redirect).toHaveBeenCalled();
    else expect(result.error).toContain('changed');
  });
  it.each([true, false])('reconciles structured targets after a lost response (%s)', async (same) => {
    const write = { select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } }) };
    write.select.mockReturnValue(write);
    const read = { eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: {
      sku: 'SKU', targeting: 'manual', campaign_name: 'Campaign', ad_group_name: 'Group', daily_budget: null, default_bid: null,
      notes: '', evidence_start: null, evidence_end: null, bidding_strategy: null, target_notes: '', targets: [{ type: 'phrase', value: same ? 'notes' : 'other' }], name_descriptor: null, campaign_template: null, ad_group_template: null, version: 1,
    }, error: null }) };
    read.eq.mockReturnValue(read);
    mocks.createClient.mockResolvedValue({ from: () => ({ insert: () => write, select: () => read }) });
    const input = form('0'); input.set('targets', JSON.stringify([{ type: 'phrase', value: 'notes' }]));
    const result = await saveDraft({ error: null }, input);
    if (same) expect(mocks.redirect).toHaveBeenCalled(); else expect(result.error).toContain('changed');
  });
  it('rejects malformed values before creating a client', async () => {
    const input = form('0'); input.set('daily_budget', '0');
    expect((await saveDraft({ error: null }, input)).error).toContain('positive');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it.each([true, false])('reconciles retries only if evidence dates match (%s)', async (same) => {
    const write = { select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } }) };
    write.select.mockReturnValue(write);
    const read = { eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: {
      sku: 'SKU', targeting: 'manual', campaign_name: 'Campaign', ad_group_name: 'Group', daily_budget: null, default_bid: null,
      notes: '', evidence_start: '2026-01-01', evidence_end: same ? '2026-01-31' : '2026-01-30', bidding_strategy: null, target_notes: '', targets: [], name_descriptor: null, campaign_template: null, ad_group_template: null, version: 1,
    }, error: null }) };
    read.eq.mockReturnValue(read);
    mocks.createClient.mockResolvedValue({ from: () => ({ insert: () => write, select: () => read }) });
    const input = form('0'); input.set('evidence_start', '2026-01-01'); input.set('evidence_end', '2026-01-31');
    const result = await saveDraft({ error: null }, input);
    if (same) expect(mocks.redirect).toHaveBeenCalled(); else expect(result.error).toContain('changed');
  });
});
