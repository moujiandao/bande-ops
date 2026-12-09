/** Coverage based on an inventory of product ads and their parent states. */
export type Coverage = 'automatic' | 'manual' | 'both' | 'neither' | 'unknown';

export interface ProductAdMembership {
  sku: string | null;
  targeting: 'automatic' | 'manual' | null;
  campaignState: 'enabled' | 'paused' | 'archived' | null;
  adGroupState: 'enabled' | 'paused' | 'archived' | null;
  adState: 'enabled' | 'paused' | 'archived' | null;
}

/**
 * Only a complete source snapshot can prove absence. An unresolved product or
 * state can hide a matching enabled ad and therefore prevents a coverage claim.
 */
export function productCoverage(
  sku: string,
  memberships: ProductAdMembership[],
  complete: boolean,
): Coverage {
  if (!complete) return 'unknown';

  const relevant = memberships.filter((ad) => ad.sku === sku);
  const enabled = relevant.filter((ad) =>
    ad.campaignState === 'enabled' && ad.adGroupState === 'enabled' && ad.adState === 'enabled',
  );
  const automatic = enabled.some((ad) => ad.targeting === 'automatic');
  const manual = enabled.some((ad) => ad.targeting === 'manual');
  if (automatic && manual) return 'both';

  const unresolved = memberships.some((ad) => {
    if (ad.sku !== null && ad.sku !== sku) return false;
    const states = [ad.campaignState, ad.adGroupState, ad.adState];
    if (states.some((state) => state === 'paused' || state === 'archived')) return false;
    return ad.sku === null || states.includes(null) || ad.targeting === null;
  });
  if (unresolved) return 'unknown';
  if (automatic) return 'automatic';
  if (manual) return 'manual';
  return 'neither';
}
