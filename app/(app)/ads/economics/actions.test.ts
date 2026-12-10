import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createClient: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
import { saveEconomics } from './actions';
describe('saveEconomics', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.requireUser.mockResolvedValue({ role: 'staff' }); });
  it('checks authentication first', async () => {
    mocks.requireUser.mockRejectedValue(new Error('unauthenticated'));
    await expect(saveEconomics({ error: null, saved: false }, new FormData())).rejects.toThrow('unauthenticated');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it('persists exact cents and reports database errors', async () => {
    const maybeSingle = vi.fn().mockResolvedValueOnce({ data: { version: 1 }, error: null }).mockResolvedValueOnce({ data: null, error: { message: 'failed' } });
    const select = vi.fn(() => ({ maybeSingle }));
    const insert = vi.fn(() => ({ select }));
    mocks.createClient.mockResolvedValue({ from: () => ({ insert }) });
    const form = new FormData(); form.set('sku','SKU'); form.set('version','0'); form.set('price','25.01'); form.set('landed_cost','0');
    expect((await saveEconomics({ error: null, saved: false }, form)).saved).toBe(true);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ sku: 'SKU', price_cents: 2501, landed_cost_cents: 0, amazon_fees_cents: null }));
    expect((await saveEconomics({ error: null, saved: false }, form)).error).toContain('Could not save');
  });
  it('rejects stale updates without overwriting another editor', async () => {
    const query = { eq: vi.fn(), select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) };
    query.eq.mockReturnValue(query); query.select.mockReturnValue(query);
    mocks.createClient.mockResolvedValue({ from: () => ({ update: () => query, select: () => query }) });
    const form = new FormData(); form.set('sku','SKU'); form.set('version','1');
    const result = await saveEconomics({ error: null, saved: false }, form);
    expect(result.error).toContain('changed');
    expect(query.eq).toHaveBeenCalledWith('version', 1);
  });

  it.each(['0', '1'])('recognizes a successful save retried from version %s', async (version) => {
    const write = { eq: vi.fn(), select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue(version === '0' ? { data: null, error: { code: '23505' } } : { data: null, error: null }) };
    write.eq.mockReturnValue(write); write.select.mockReturnValue(write);
    const read = { eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: { version: Number(version) + 1, price_cents: 2501, landed_cost_cents: 0, amazon_fees_cents: null, other_cost_cents: null }, error: null }) };
    read.eq.mockReturnValue(read);
    mocks.createClient.mockResolvedValue({ from: () => ({ insert: () => write, update: () => write, select: () => read }) });
    const form = new FormData(); form.set('sku', 'SKU'); form.set('version', version); form.set('price', '25.01'); form.set('landed_cost', '0');
    expect((await saveEconomics({ error: null, saved: false }, form)).saved).toBe(true);
  });

});
