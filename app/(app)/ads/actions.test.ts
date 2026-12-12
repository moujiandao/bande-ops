import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  createAdminClient: vi.fn(),
  rpc: vi.fn(),
  source: vi.fn(),
  account: vi.fn(),
  sync: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('@/lib/ads', () => ({ AdsApiClient: class {} }));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/lib/env/mode', () => ({ getDataSourceMode: () => ({ ads: mocks.source() }) }));
vi.mock('@/lib/ads/membership-sync', () => ({
  configuredMembershipAccount: mocks.account, syncAdsMembership: mocks.sync,
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));

import { refreshAdsMembershipAction } from './actions';

const account = { profileId: '123', sellerAccountId: 'isolated-seller', source: 'production' };

describe('refreshAdsMembershipAction', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.source.mockReturnValue('production');
    mocks.account.mockReturnValue(account);
    mocks.createAdminClient.mockReturnValue({ rpc: mocks.rpc });
  });

  it('rejects anonymous callers before reading or writing membership', async () => {
    mocks.requireUser.mockRejectedValue(new Error('Unauthenticated'));
    await expect(refreshAdsMembershipAction()).rejects.toThrow('Unauthenticated');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.sync).not.toHaveBeenCalled();
  });

  it.each(['owner', 'staff'])('allows an authenticated %s to refresh the scoped mirror', async role => {
    mocks.requireUser.mockResolvedValue({ role });
    const record = { p_profile_id: '123' };
    mocks.sync.mockImplementation(async ({ publish }) => publish(record));
    await refreshAdsMembershipAction();
    expect(mocks.sync).toHaveBeenCalledWith(expect.objectContaining({ account }));
    expect(mocks.rpc).toHaveBeenCalledWith('ads_record_membership_refresh', record);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ads');
  });

  it.each(['fake', 'sandbox'])('skips refresh in %s mode', async source => {
    mocks.requireUser.mockResolvedValue({ role: 'owner' });
    mocks.source.mockReturnValue(source);
    await refreshAdsMembershipAction();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('skips both the provider and admin clients when the environment is ineligible', async () => {
    mocks.requireUser.mockResolvedValue({ role: 'owner' });
    mocks.account.mockReturnValue(null);
    await refreshAdsMembershipAction();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.sync).not.toHaveBeenCalled();
  });
});
