import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createClient: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
import { savePreferences } from './actions';
function form(template = '{sku} - {targeting}') {
  const f = new FormData(); f.set('campaign_template', template); f.set('ad_group_template', template); return f;
}
describe('savePreferences', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.requireUser.mockResolvedValue({ role: 'staff' }); });
  it('checks authentication first', async () => {
    mocks.requireUser.mockRejectedValue(new Error('unauthenticated'));
    await expect(savePreferences({ error: null, saved: false }, form())).rejects.toThrow('unauthenticated');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it('rejects unsupported tokens without database writes', async () => {
    const result = await savePreferences({ error: null, saved: false }, form('{sku} {typo}'));
    expect(result.saved).toBe(false); expect(result.error).toContain('Use only'); expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it('persists templates and reports database failures', async () => {
    const upsert = vi.fn().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'failed' } });
    mocks.createClient.mockResolvedValue({ from: () => ({ upsert }) });
    expect((await savePreferences({ error: null, saved: false }, form())).saved).toBe(true);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ campaign_template: '{sku} - {targeting}' }), expect.anything());
    expect((await savePreferences({ error: null, saved: false }, form())).error).toContain('Could not save');
  });
});
