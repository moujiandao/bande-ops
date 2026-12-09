import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createClient: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
import { saveThresholds } from './threshold-actions';
describe('saveThresholds', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.requireUser.mockResolvedValue({ role: 'staff' }); });
  it('checks authentication before writing', async () => {
    mocks.requireUser.mockRejectedValue(new Error('unauthenticated'));
    await expect(saveThresholds({ error: null, saved: false }, new FormData())).rejects.toThrow('unauthenticated');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it('stores chosen values and reports failures', async () => {
    const upsert = vi.fn().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'failed' } });
    mocks.createClient.mockResolvedValue({ from: () => ({ upsert }) });
    const form = new FormData(); form.set('min_waste_clicks', '12'); form.set('min_waste_spend', '20.50');
    expect((await saveThresholds({ error: null, saved: false }, form)).saved).toBe(true);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ min_waste_clicks: 12, min_waste_spend: 20.5, min_out_of_budget_days: null }), expect.anything());
    expect((await saveThresholds({ error: null, saved: false }, form)).error).toContain('Could not save');
  });
});
