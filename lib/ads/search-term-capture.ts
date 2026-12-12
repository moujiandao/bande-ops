import 'server-only';
import type { AdsApiClient, CaptureAccount } from './client';
import { DEFAULT_MARKETPLACE } from './types';
import { linkCapturedMembership } from './v3-membership';
import { isSearchTermTotal } from './search-term-observations';

type ReviewedCampaignScope = {
  profileId: string;
  marketplaceId: string;
  apiCampaignId: string;
  apiAdGroupId: string;
  consoleCampaignId: string;
  consoleAdGroupId: string;
  adId: string;
  reportId: string;
};

const shortDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

function readPlacementAsin(productUrl: unknown, term: string): string {
  if (typeof productUrl !== 'string' || !URL.canParse(productUrl)) {
    throw new Error('Search-term placement has an invalid product URL.');
  }
  const url = new URL(productUrl);
  const asin = url.pathname.match(/^\/(?:dp|gp\/product)\/([A-Z0-9]{10})\/?$/i)?.[1]?.toUpperCase();
  if (url.origin !== 'https://www.amazon.com' || url.username || url.password || url.search || url.hash ||
      !asin || term.trim().toUpperCase() !== asin) {
    throw new Error('Search-term placement does not match its Amazon product link.');
  }
  return asin;
}

/** Retain observed terms and source counts at ad-group scope. */
export function stageObservedSearchTerms({ archive, crosswalk, reconciliation, membership, account, selection, now }: {
  archive: { observedAt: string; capture: { scope: string; date: string; rows: unknown[]; totalRows: number } };
  crosswalk: ReviewedCampaignScope;
  reconciliation: { result: { status: string }; crosswalk: { adId: string }; selection: {
    scope: { profileId: string; marketplaceId: string; startDate: string; endDate: string };
  } };
  membership: Awaited<ReturnType<AdsApiClient['readMembershipPages']>>;
  account: CaptureAccount;
  selection: { campaignId: string; consoleCampaignId: string; reportId: string };
  now: number;
}) {
  const { id: marketplaceId, countryCode } = DEFAULT_MARKETPLACE;
  const range = reconciliation.selection.scope;
  if (account.source !== 'production' || membership.source !== account.source || membership.profileId !== account.profileId ||
      membership.marketplaceId !== marketplaceId || membership.profile.countryCode !== countryCode ||
      membership.profile.accountInfo?.type !== 'seller' || membership.profile.accountInfo.id !== account.sellerAccountId ||
      membership.profile.accountInfo.marketplaceStringId !== marketplaceId ||
      reconciliation.result.status !== 'matched' || range.profileId !== account.profileId || range.marketplaceId !== marketplaceId ||
      crosswalk.profileId !== account.profileId || crosswalk.marketplaceId !== marketplaceId ||
      crosswalk.apiCampaignId !== selection.campaignId || crosswalk.consoleCampaignId !== selection.consoleCampaignId ||
      crosswalk.reportId !== selection.reportId || crosswalk.adId !== reconciliation.crosswalk.adId) {
    throw new Error('Search-term capture does not match the approved Ads scope.');
  }
  const linked = linkCapturedMembership(membership, { marketplaceId, catalog: [], catalogCoversSellerSkus: false });
  if (!linked?.some(ad => ad.adId === crosswalk.adId && ad.campaignId === crosswalk.apiCampaignId &&
      ad.groupId === crosswalk.apiAdGroupId && ad.sku && ad.campaignState !== null && ad.adGroupState !== null)) {
    throw new Error('Search-term capture does not have a reviewed product-ad link.');
  }

  const { capture, observedAt } = archive;
  const observed = Date.parse(observedAt);
  const start = Date.parse(range.startDate);
  const end = Date.parse(range.endDate);
  const year = range.endDate.slice(0, 4);
  if (!/^[A-Z0-9]+$/.test(crosswalk.consoleAdGroupId) ||
      capture.scope !== `/cm/sp/campaigns/${crosswalk.consoleCampaignId}/ad-groups/${crosswalk.consoleAdGroupId}/search-terms` ||
      range.startDate.slice(0, 4) !== year || !Number.isFinite(start) || !Number.isFinite(end) || end < start ||
      !Number.isFinite(observed) || observed > now || observed < end ||
      capture.date !== `${shortDay.format(start)} - ${shortDay.format(end)}, ${year}` ||
      !Number.isSafeInteger(capture.totalRows) || !Array.isArray(capture.rows) ||
      !capture.rows.length || capture.rows.length > 501) {
    throw new Error('Search-term capture does not match the reviewed ad group and dates.');
  }

  const terms = capture.rows.flatMap(raw => {
    if (!raw || typeof raw !== 'object' || !('customerSearchTerm' in raw) || !('target' in raw) ||
        typeof raw.customerSearchTerm !== 'string' || !raw.customerSearchTerm.trim() ||
        raw.customerSearchTerm.length > 500 || typeof raw.target !== 'string' || raw.target.length > 500) {
      throw new Error('Search-term capture contains an invalid source row.');
    }
    if (isSearchTermTotal(raw.customerSearchTerm, raw.target, capture.totalRows)) return [];
    return [{
      term: raw.customerSearchTerm, target: raw.target,
      ...('productUrl' in raw && { placementAsin: readPlacementAsin(raw.productUrl, raw.customerSearchTerm) }),
    }];
  });
  if (!terms.length || terms.length > 500 || terms.length > capture.totalRows) {
    throw new Error('Search-term capture has an invalid observation count.');
  }
  return {
    marketplace_id: crosswalk.marketplaceId, profile_id: crosswalk.profileId,
    campaign_id: crosswalk.apiCampaignId, ad_group_id: crosswalk.apiAdGroupId,
    start_date: range.startDate, end_date: range.endDate,
    observed_at: observedAt, source: 'ads-console',
    captured_rows: terms.length, total_rows: capture.totalRows, terms,
  };
}
