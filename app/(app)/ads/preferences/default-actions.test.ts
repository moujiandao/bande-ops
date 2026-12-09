import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createClient: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
import { saveDraftDefaults } from './default-actions';
describe('saveDraftDefaults', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.requireUser.mockResolvedValue({ role: 'staff' }); });
  it('checks authentication before writing', async () => {
    mocks.requireUser.mockRejectedValue(new Error('unauthenticated'));
    await expect(saveDraftDefaults({ error: null, saved: false }, new FormData())).rejects.toThrow('unauthenticated');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it('stores validated defaults and reports failures', async () => {
    const upsert = vi.fn().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'failed' } });
    mocks.createClient.mockResolvedValue({ from: () => ({ upsert }) });
    const form = new FormData(); form.set('daily_budget', '20.50'); form.set('bidding_strategy', 'fixed');
    expect((await saveDraftDefaults({ error: null, saved: false }, form)).saved).toBe(true);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ daily_budget: 20.5, bidding_strategy: 'fixed', default_bid: null }), expect.anything());
    expect((await saveDraftDefaults({ error: null, saved: false }, form)).error).toContain('Could not save');
  });
});
