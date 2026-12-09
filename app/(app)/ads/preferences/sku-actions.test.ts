import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createClient: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
import { saveSkuPreference } from './sku-actions';
function form(choice: string, reason: string) {
  const f = new FormData(); f.set('sku', 'SKU'); f.set('choice', choice); f.set('reason', reason); return f;
}
describe('saveSkuPreference', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.requireUser.mockResolvedValue({ role: 'staff' }); });
  it('requires authentication before writing', async () => {
    mocks.requireUser.mockRejectedValue(new Error('unauthenticated'));
    await expect(saveSkuPreference({ error: null }, form('include', ''))).rejects.toThrow('unauthenticated');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it('requires a reason for exclusions', async () => {
    expect((await saveSkuPreference({ error: null }, form('exclude', '  '))).error).toContain('reason');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it('saves a trimmed exclusion reason and clears it on inclusion', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    mocks.createClient.mockResolvedValue({ from: () => ({ upsert }) });
    await saveSkuPreference({ error: null }, form('exclude', ' intentionally paused '));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ sku: 'SKU', excluded: true, reason: 'intentionally paused' }), expect.anything());
    await saveSkuPreference({ error: null }, form('include', 'old reason'));
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ excluded: false, reason: '' }), expect.anything());
  });
});
