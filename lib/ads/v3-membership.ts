import { linkProductAds, type MembershipSources } from './membership';

type MembershipLists = { campaigns: unknown[]; adGroups: unknown[]; productAds: unknown[] };
export type NormalizedMembership = Pick<MembershipSources, 'campaigns' | 'groups' | 'ads'>;
type CatalogEvidence = Pick<MembershipSources, 'catalog' | 'catalogCoversSellerSkus'> & { marketplaceId: string };

function rows(pages: unknown[], entity: keyof MembershipLists): Record<string, unknown>[] {
  return pages.flatMap(page => {
    if (!page || typeof page !== 'object') throw new Error(`Invalid Ads ${entity} page.`);
    const entries = (page as Record<string, unknown>)[entity];
    if (!Array.isArray(entries)) throw new Error(`Missing Ads ${entity} list.`);
    return entries.map(row => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(`Invalid Ads ${entity} row.`);
      return row as Record<string, unknown>;
    });
  });
}

function identifier(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== 'string' || value.trim() === '' || value !== value.trim()) {
    throw new Error(`Invalid Ads membership ${key}.`);
  }
  return value;
}

function optionalIdentity(row: Record<string, unknown>, key: 'sku' | 'asin'): string | null {
  const value = row[key];
  if (value == null) return null;
  // Seller SKUs are opaque strings. Whitespace may be meaningful to the join.
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`Invalid Ads membership ${key}.`);
  return value;
}

// The existing campaign table defaults an unrecognized state to paused. The
// coverage join must preserve uncertainty to avoid making a false absence claim.
function state(value: unknown) {
  switch (value) {
    case 'ENABLED': return 'enabled';
    case 'PAUSED': return 'paused';
    case 'ARCHIVED': return 'archived';
    default: return null;
  }
}

function targeting(value: unknown) {
  if (value === 'AUTO') return 'automatic';
  if (value === 'MANUAL') return 'manual';
  return null;
}

/** Normalize entity rows after transport pagination validation. */
function normalizeMembership(lists: MembershipLists): NormalizedMembership {
  return {
    campaigns: rows(lists.campaigns, 'campaigns').map(row => ({
      id: identifier(row, 'campaignId'), state: state(row.state), targeting: targeting(row.targetingType),
    })),
    groups: rows(lists.adGroups, 'adGroups').map(row => ({
      id: identifier(row, 'adGroupId'), campaignId: identifier(row, 'campaignId'), state: state(row.state),
    })),
    ads: rows(lists.productAds, 'productAds').map(row => ({
      id: identifier(row, 'adId'), campaignId: identifier(row, 'campaignId'), groupId: identifier(row, 'adGroupId'),
      sku: optionalIdentity(row, 'sku'), asin: optionalIdentity(row, 'asin'), state: state(row.state),
    })),
  };
}

/** Link an already scoped capture to the same marketplace's catalog.
 * This does not certify that the requested states prove absence.
 */
export function linkCapturedMembership(capture: MembershipLists & { marketplaceId: string }, catalog: CatalogEvidence) {
  if (!capture.marketplaceId || capture.marketplaceId !== catalog.marketplaceId) {
    throw new Error('Ads membership and catalog marketplace do not match.');
  }
  const normalized = normalizeMembership(capture);
  if (!normalized.campaigns.length || !normalized.groups.length || !normalized.ads.length) return null;
  return linkProductAds({
    ...normalized,
    catalog: catalog.catalog,
    catalogCoversSellerSkus: catalog.catalogCoversSellerSkus,
  });
}
