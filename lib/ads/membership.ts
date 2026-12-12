import type { ProductAdMembership } from './coverage';

type State = ProductAdMembership['adState'];

interface CatalogProduct {
  sku: string;
  asin: string | null;
}

interface MembershipCampaign {
  id: string;
  state: State;
  targeting: ProductAdMembership['targeting'];
}

interface MembershipGroup {
  id: string;
  campaignId: string;
  state: State;
}

interface MembershipAd {
  id: string;
  campaignId: string;
  groupId: string;
  state: State;
  sku: string | null;
  asin: string | null;
}

export interface MembershipSources {
  /** Source verification keeps all three lists in one marketplace and Ads profile. */
  campaigns: MembershipCampaign[];
  groups: MembershipGroup[];
  ads: MembershipAd[];
  catalog: CatalogProduct[];
  /** True only for a catalog known to cover the seller's SKUs in this marketplace. */
  catalogCoversSellerSkus: boolean;
}

export interface LinkedProductAd extends ProductAdMembership {
  adId: string;
  campaignId: string;
  groupId: string;
}

function uniqueIndex<T>(rows: T[], key: (row: T) => string) {
  const result = new Map<string, T | null>();
  for (const row of rows) {
    const id = key(row);
    result.set(id, result.has(id) ? null : row);
  }
  return result;
}

/** Join already validated source rows. Keep ambiguous identities unresolved. */
export function linkProductAds({ campaigns, groups, ads, catalog, catalogCoversSellerSkus }: MembershipSources): LinkedProductAd[] | null {
  const byCampaign = uniqueIndex(campaigns, row => row.id);
  const byGroup = uniqueIndex(groups, row => row.id);
  const byAd = uniqueIndex(ads, row => row.id);
  const bySku = uniqueIndex(catalog, row => row.sku);
  // A fully read FBA-derived catalog can still omit seller SKUs. Even with all
  // SKUs present, a missing ASIN could conceal a second match.
  const knownAsins = catalog.flatMap(({ sku, asin }) => asin ? [{ sku, asin }] : []);
  const byAsin = catalogCoversSellerSkus && knownAsins.length === catalog.length && bySku.size === catalog.length
    ? uniqueIndex(knownAsins, row => row.asin)
    : null;

  if (byAd.size !== ads.length) return null;
  return ads.map(ad => {
    const group = byGroup.get(ad.groupId);
    const campaign = byCampaign.get(ad.campaignId);
    const parentMatches = group?.campaignId === ad.campaignId;
    const catalogSku = ad.sku === null ? undefined : bySku.get(ad.sku);
    const conflictingAsin = catalogSku?.asin && ad.asin && catalogSku.asin !== ad.asin;
    let sku = ad.sku;
    if (catalogSku === null || conflictingAsin) sku = null;
    else if (sku === null && ad.asin) sku = byAsin?.get(ad.asin)?.sku ?? null;

    return {
      adId: ad.id,
      campaignId: ad.campaignId,
      groupId: ad.groupId,
      sku,
      targeting: parentMatches ? campaign?.targeting ?? null : null,
      campaignState: parentMatches ? campaign?.state ?? null : null,
      adGroupState: parentMatches ? group.state : null,
      adState: ad.state,
    };
  });
}
