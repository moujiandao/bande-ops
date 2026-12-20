import type { AdsApiClient, CaptureAccount } from './client';
import type { LinkedProductAd } from './membership';
import { DEFAULT_MARKETPLACE } from './types';
import { linkCapturedMembership } from './v3-membership';

const MEMBERSHIP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface MembershipSnapshotWrite {
  p_marketplace_id: string;
  p_profile_id: string;
  p_status: 'complete' | 'incomplete';
  p_synced_at: string;
  p_expires_at: string;
  p_memberships: LinkedProductAd[];
}

export function configuredMembershipAccount(): CaptureAccount | null {
  const databaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!databaseUrl || !URL.canParse(databaseUrl)) return null;
  const database = new URL(databaseUrl);
  const isLoopback = database.protocol === 'http:' && database.hostname === '127.0.0.1' && Boolean(database.port);
  const isHostedHttps = database.protocol === 'https:' && Boolean(database.hostname) && database.hostname !== '127.0.0.1';
  if ((!isLoopback && !isHostedHttps) || database.pathname !== '/' ||
      database.username || database.password || database.search || database.hash) return null;
  const profileId = process.env.ADS_CAPTURE_EXPECTED_PROFILE_ID?.trim();
  const sellerAccountId = process.env.ADS_CAPTURE_EXPECTED_SELLER_ID?.trim();
  if (!profileId || !sellerAccountId || profileId !== process.env.ADS_PROFILE_ID?.trim()) return null;
  return { profileId, sellerAccountId, source: 'production' };
}

export async function syncAdsMembership({
  client, account, publish, now = () => new Date(),
}: {
  client: Pick<AdsApiClient, 'readMembershipPages'>;
  account: CaptureAccount;
  publish: (snapshot: MembershipSnapshotWrite) => PromiseLike<{ error: unknown }>;
  now?: () => Date;
}): Promise<void> {
  if (account.source !== 'production') throw new Error('Product coverage requires the production Ads source.');
  const startedAt = now();
  const marketplaceId = DEFAULT_MARKETPLACE.id;
  let memberships: LinkedProductAd[] = [];
  let status: MembershipSnapshotWrite['p_status'] = 'incomplete';

  try {
    const capture = await client.readMembershipPages(account);
    if (capture.profileId === account.profileId && capture.source === account.source &&
        capture.marketplaceId === marketplaceId && capture.stateFilter.includes('ENABLED')) {
      // The FBA catalog cannot resolve an ASIN to a unique seller SKU across
      // the entire marketplace. Use the explicit seller SKUs from the capture.
      const linked = linkCapturedMembership(capture, { marketplaceId, catalog: [], catalogCoversSellerSkus: false });
      if (linked?.length) {
        memberships = linked;
        status = 'complete';
      }
    }
  } catch {
    // Record an incomplete attempt without surfacing provider response bodies.
  }

  const { error } = await publish({
    p_marketplace_id: marketplaceId,
    p_profile_id: account.profileId,
    p_status: status,
    p_synced_at: startedAt.toISOString(),
    p_expires_at: new Date(startedAt.getTime() + MEMBERSHIP_MAX_AGE_MS).toISOString(),
    p_memberships: memberships,
  });
  if (error) throw new Error('Could not record the Ads membership refresh.');
}
