'use server';

import { requireUser } from '@/lib/auth/guard';
import { getDataSourceMode } from '@/lib/env/mode';
import { AdsApiClient } from '@/lib/ads/client';
import { configuredMembershipAccount } from '@/lib/ads/membership-sync';
import { fakeTargetSource } from '@/lib/ads/fake-target-review';
import { targetReview } from '@/lib/ads/target-review';

export async function loadTargets(extended: boolean) {
  await requireUser();
  try {
    const mode = getDataSourceMode().ads;
    const now = new Date();
    if (mode === 'fake') return targetReview(fakeTargetSource(now), now, extended === true);
    const account = configuredMembershipAccount();
    const configured = process.env.ADS_TARGETING_REPORTS;
    if (!account || mode !== 'production' || !configured || configured.length > 4096) return null;
    const source = await new AdsApiClient().readTargetReview(account, JSON.parse(configured));
    return targetReview(source, now, extended === true);
  } catch {
    return null;
  }
}
