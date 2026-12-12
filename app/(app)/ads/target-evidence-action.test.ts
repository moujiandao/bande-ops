import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createAdminClient: vi.fn(), configuredMembershipAccount: vi.fn(), readTargetEvidencePages: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/env/mode', () => ({ getDataSourceMode: () => ({ ads: 'production' }) }));
vi.mock('@/lib/ads/client', () => ({
  AdsApiClient: class {
    readTargetEvidencePages = mocks.readTargetEvidencePages;
  },
}));
vi.mock('@/lib/auth/guard', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('@/lib/ads/membership-sync', () => ({ configuredMembershipAccount: mocks.configuredMembershipAccount }));
import { readTargetEvidence } from './target-evidence-action';

describe('readTargetEvidence', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.requireUser.mockResolvedValue({ role: 'staff' }); });

  it('requires authentication before reading the service-only snapshot', async () => {
    mocks.requireUser.mockRejectedValue(new Error('unauthenticated'));
    await expect(readTargetEvidence('SKU')).rejects.toThrow('unauthenticated');
    expect(mocks.configuredMembershipAccount).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('does not read evidence without a configured isolated Ads scope', async () => {
    mocks.configuredMembershipAccount.mockReturnValue(null);
    await expect(readTargetEvidence('SKU')).resolves.toEqual({ state: 'unavailable' });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it.each(['owner', 'staff'])('scopes the snapshot and makes no Ads call on incomplete coverage for %s', async (role) => {
    mocks.requireUser.mockResolvedValue({ role });
    mocks.configuredMembershipAccount.mockReturnValue({ profileId: '123', sellerAccountId: 'test', source: 'production' });
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { status: 'incomplete' }, error: null }),
    };
    mocks.createAdminClient.mockReturnValue({ from: () => query });

    await expect(readTargetEvidence('SKU')).resolves.toEqual({ state: 'unavailable' });
    expect(query.eq.mock.calls).toEqual([
      ['marketplace_id', 'ATVPDKIKX0DER'], ['profile_id', '123'], ['source', 'production'],
    ]);
    expect(mocks.readTargetEvidencePages).not.toHaveBeenCalled();
  });
});
