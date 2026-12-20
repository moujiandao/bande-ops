import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configuredMembershipAccount, syncAdsMembership } from './membership-sync';
import { DEFAULT_MARKETPLACE } from './types';
import { linkCapturedMembership } from './v3-membership';

vi.mock('./v3-membership', () => ({ linkCapturedMembership: vi.fn() }));

const marketplaceId = DEFAULT_MARKETPLACE.id;
const account = { profileId: '100', sellerAccountId: 'isolated-seller', source: 'production' } as const;
// The parser is verified separately against a retained external capture.
const scope = { ...account, marketplaceId, stateFilter: ['ENABLED', 'PAUSED', 'ARCHIVED'] };
const ad = {
  sku: 'internal-sku', adId: 'ad', campaignId: 'campaign', groupId: 'group',
  adState: 'enabled', adGroupState: 'enabled', campaignState: 'enabled', targeting: 'automatic',
} as const;

describe('membership environment', () => {
  beforeEach(() => {
    vi.stubEnv('ADS_PROFILE_ID', account.profileId);
    vi.stubEnv('ADS_CAPTURE_EXPECTED_PROFILE_ID', account.profileId);
    vi.stubEnv('ADS_CAPTURE_EXPECTED_SELLER_ID', account.sellerAccountId);
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    'http://example.supabase.co',
    'http://127.0.0.1:57521@elsewhere.test',
    'https://user:pass@example.supabase.co',
    'https://example.supabase.co/extra',
    'https://example.supabase.co?query=1',
    'https://example.supabase.co#frag',
    'https://127.0.0.1:57521',
    'http://127.0.0.1',
  ])('does not configure a live refresh for %s', url => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
    expect(configuredMembershipAccount()).toBeNull();
  });

  it.each(['http://127.0.0.1:57521', 'https://example.supabase.co'])(
    'requires the independently expected profile for %s', url => {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
      expect(configuredMembershipAccount()).toEqual(account);
      vi.stubEnv('ADS_PROFILE_ID', 'unexpected');
      expect(configuredMembershipAccount()).toBeNull();
    },
  );
});

describe('syncAdsMembership', () => {
  const readMembershipPages = vi.fn();
  const publish = vi.fn();
  const now = () => new Date('2026-12-12T12:00:00Z');
  const refresh = () => syncAdsMembership({ account, client: { readMembershipPages }, publish, now });

  beforeEach(() => {
    vi.resetAllMocks();
    publish.mockResolvedValue({ error: null });
    readMembershipPages.mockResolvedValue(scope);
    vi.mocked(linkCapturedMembership).mockReturnValue([ad]);
  });

  it('writes the normalized evidence for the verified scope with an explicit expiry', async () => {
    await refresh();
    expect(readMembershipPages).toHaveBeenCalledWith(account);
    expect(publish).toHaveBeenCalledWith({
      p_marketplace_id: marketplaceId, p_profile_id: account.profileId, p_status: 'complete',
      p_synced_at: '2026-12-12T12:00:00.000Z', p_expires_at: '2026-12-13T12:00:00.000Z',
      p_memberships: [ad],
    });
  });

  it.each(['wrong scope', 'empty evidence', 'read failure', 'normalization failure'])('records %s as incomplete', async scenario => {
    if (scenario === 'wrong scope') readMembershipPages.mockResolvedValue({ ...scope, profileId: 'other' });
    if (scenario === 'empty evidence') vi.mocked(linkCapturedMembership).mockReturnValue(null);
    if (scenario === 'read failure') readMembershipPages.mockRejectedValue(new Error('provider error'));
    if (scenario === 'normalization failure') vi.mocked(linkCapturedMembership).mockImplementation(() => {
      throw new Error('invalid membership');
    });
    await refresh();
    expect(publish).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ p_status: 'incomplete', p_memberships: [] }));
  });

  it('reports a mirror write failure without exposing provider details', async () => {
    publish.mockResolvedValue({ error: { message: 'private error' } });
    await expect(refresh()).rejects.toThrow('Could not record the Ads membership refresh.');
  });
});
