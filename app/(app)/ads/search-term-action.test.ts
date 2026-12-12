import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createAdminClient: vi.fn(), configuredMembershipAccount: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/lib/ads/membership-sync', () => ({ configuredMembershipAccount: mocks.configuredMembershipAccount }));
vi.mock('@/lib/env/mode', () => ({ getDataSourceMode: () => ({ ads: 'production' }) }));
import { readProductSearchTerms } from './search-term-action';

describe('scoped search-term evidence', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.configuredMembershipAccount.mockReturnValue({ profileId: '123', sellerAccountId: 'test', source: 'production' });
  });

  it('rejects anonymous access before the service-role read', async () => {
    mocks.requireUser.mockRejectedValue(new Error('Unauthenticated'));
    await expect(readProductSearchTerms('SKU')).rejects.toThrow('Unauthenticated');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it.each(['owner', 'staff'])('queries only the SKU’s enabled ad groups for %s', async role => {
    mocks.requireUser.mockResolvedValue({ role });
    const now = Date.now();
    const active = { adState: 'enabled', adGroupState: 'enabled', campaignState: 'enabled', targeting: 'manual' };
    const coverage = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({
        data: { status: 'complete', synced_at: new Date(now - 1000).toISOString(), expires_at: new Date(now + 1000).toISOString(),
          memberships: [
            { ...active, sku: 'SKU', groupId: '456', campaignId: '789' },
            { ...active, sku: 'OTHER', groupId: '567', campaignId: '789' },
            { ...active, sku: 'SKU', groupId: '678', campaignId: '789', adState: 'paused' },
          ] },
      }),
    };
    const observations = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [] }),
    };
    mocks.createAdminClient.mockReturnValue({ from: (table: string) => table === 'ads_membership_snapshots' ? coverage : observations });
    await expect(readProductSearchTerms('SKU')).resolves.toEqual({ state: 'missing' });
    expect(observations.eq.mock.calls).toEqual([
      ['marketplace_id', 'ATVPDKIKX0DER'], ['profile_id', '123'], ['source', 'ads-console'],
    ]);
    expect(observations.in).toHaveBeenCalledExactlyOnceWith('ad_group_id', ['456']);
  });
});
