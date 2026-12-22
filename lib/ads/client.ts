import { isUsTargetBid, type Choice } from './bid-choice';
import { indexedReceipts } from './target-bids';
import { assertTargetReports, currentTargets, normalizeTargetReport, type TargetLists } from './target-source';
import { REPORT_TIMEZONE } from './product-report-sync';
import 'server-only';

import {
  MAX_RETRIES,
  USER_AGENT,
  isRetryable,
  waitBeforeRetry,
  type RetryDelayReporter,
} from '../http/retry';
import { getAdsConfig, type AdsConfig } from './config';
import { DEFAULT_MARKETPLACE } from './types';
import type { Campaign, CampaignMetrics, CampaignState } from './types';
import { parseV3Campaign } from './v3';
import { downloadTargetReport, assertExpectedProductReport, captureExistingProductReport, captureExistingSearchTermReport, REPORT_METADATA_MEDIA_TYPE, type ExpectedProductReport } from './product-report-capture';

/**
 * The single test seam for the Ads module.
 *
 * AdsClient is a deep module: a tiny, well-typed interface that hides the whole
 * Advertising API surface — LWA auth, the profile-scoped headers, host routing,
 * and retry/backoff. Modules depend on this interface; tests inject
 * FakeAdsClient.
 */
export interface AdsClient {
  listCampaigns(): Promise<Campaign[]>;
  /**
   * Fetch performance metrics (impressions/clicks/cost/sales) for all campaigns
   * over a reporting window, in ONE batched async report (never per-campaign).
   * Missing metrics MUST come back as null (UNKNOWN), never fabricated 0s.
   */
  getCampaignMetrics(opts?: GetCampaignMetricsOptions): Promise<CampaignMetrics[]>;
  /**
   * Write a change back to a single Sponsored Products campaign — the FIRST and
   * only write-back in the app. Can pause/enable a campaign and/or change its
   * daily budget, i.e. it stops ads or changes spend, so it is always
   * user-initiated, owner-gated, confirmed, and audited at the call site
   * (`app/(app)/ads/write-actions.ts`); this seam only performs the write.
   *
   * At least one of `state` / `dailyBudget` must be supplied. Resolves on
   * success; rejects (never silently no-ops) on failure so a caller cannot
   * mistake a no-op for an applied change.
   */
  updateCampaign(input: UpdateCampaignInput): Promise<void>;
}

/** A single-campaign write. At least one mutable field must be present. */
export interface UpdateCampaignInput {
  campaignId: string;
  /** New lifecycle state (e.g. 'paused' to stop the campaign). */
  state?: CampaignState;
  /** New daily budget (currency amount, > 0). */
  dailyBudget?: number;
}

/** Options for {@link AdsClient.getCampaignMetrics}. */
export interface GetCampaignMetricsOptions {
  /** Inclusive report start date, 'YYYY-MM-DD'. Defaults to a recent window. */
  startDate?: string;
  /** Inclusive report end date, 'YYYY-MM-DD'. Defaults to today. */
  endDate?: string;
}

// Transport policy (retry tuning, Retry-After, UA) is shared with lib/amazon.

// LWA token exchange endpoint (same as SP-API uses; the creds differ).
const LWA_TOKEN_URL = 'https://api.amazon.com/auth/o2/token';
/** Refresh this many ms before real expiry to avoid edge-of-expiry races. */
const EXPIRY_SKEW_MS = 60_000;

/**
 * LWA scope requested at token exchange for the Advertising API. The campaign
 * management scope is what the v3 Sponsored Products endpoints require.
 */
const ADS_LWA_SCOPE = 'advertising::campaign_management';

/**
 * Vendored (per-endpoint) media type for the Sponsored Products v3 campaigns
 * list endpoint, sent as BOTH Content-Type and Accept. v3 replaces the generic
 * application/json of v2 with these versioned, resource-scoped media types.
 */
const SP_CAMPAIGN_V3_MEDIA_TYPE = 'application/vnd.spCampaign.v3+json';

const MEMBERSHIP_LISTS = {
  campaigns: { path: '/sp/campaigns/list', mediaType: SP_CAMPAIGN_V3_MEDIA_TYPE, id: 'campaignId' },
  adGroups: { path: '/sp/adGroups/list', mediaType: 'application/vnd.spAdGroup.v3+json', id: 'adGroupId' },
  productAds: { path: '/sp/productAds/list', mediaType: 'application/vnd.spProductAd.v3+json', id: 'adId' },
} as const;

type MembershipEntity = keyof typeof MEMBERSHIP_LISTS;
const MEMBERSHIP_STATES = ['ENABLED', 'PAUSED', 'ARCHIVED'] as const;

const TARGET_LISTS = [
  { path: '/sp/keywords/list', mediaType: 'application/vnd.spKeyword.v3+json', collection: 'keywords', id: 'keywordId', campaignLevel: false },
  { path: '/sp/targets/list', mediaType: 'application/vnd.spTargetingClause.v3+json', collection: 'targetingClauses', id: 'targetId', campaignLevel: false },
  { path: '/sp/negativeKeywords/list', mediaType: 'application/vnd.spNegativeKeyword.v3+json', collection: 'negativeKeywords', id: 'keywordId', campaignLevel: false },
  { path: '/sp/negativeTargets/list', mediaType: 'application/vnd.spNegativeTargetingClause.v3+json', collection: 'negativeTargetingClauses', id: 'targetId', campaignLevel: false },
  { path: '/sp/campaignNegativeKeywords/list', mediaType: 'application/vnd.spCampaignNegativeKeyword.v3+json', collection: 'campaignNegativeKeywords', id: 'keywordId', campaignLevel: true },
  { path: '/sp/campaignNegativeTargets/list', mediaType: 'application/vnd.spCampaignNegativeTargetingClause.v3+json', collection: 'campaignNegativeTargetingClauses', id: 'targetId', campaignLevel: true },
] as const;
export type TargetEvidenceCollection = (typeof TARGET_LISTS)[number]['collection'];
export type TargetEvidenceGroup = { campaignId: string; adGroupId: string };

export interface CaptureAccount {
  profileId: string;
  sellerAccountId: string;
  source: 'sandbox' | 'production';
}

interface AdsProfileResponse {
  profileId?: unknown;
  countryCode?: unknown;
  currencyCode?: unknown;
  timezone?: unknown;
  accountInfo?: { id?: unknown; type?: unknown; marketplaceStringId?: unknown };
}

/** How many campaigns to request per page on the v3 list endpoint. */
const LIST_PAGE_SIZE = 100;

/**
 * Budget type for a v3 Sponsored Products campaign budget object. Only DAILY is
 * exercised here (the only budget the app edits).
 */
const SP_BUDGET_TYPE_DAILY = 'DAILY';

/**
 * Vendored media type for CREATING a v3 async report (POST /reporting/reports).
 * Sent as BOTH Content-Type and Accept on the create call.
 */
const CREATE_ASYNC_REPORT_MEDIA_TYPE =
  'application/vnd.createasyncreportrequest.v3+json';

/** Report type for the Sponsored Products campaign-level performance report. */
const SP_CAMPAIGNS_REPORT_TYPE_ID = 'spCampaigns';

/**
 * v3 report columns we request. cost is ad spend; sales is the attribution-
 * windowed attributed sales. ACOS/ROAS are NOT columns — Amazon never returns
 * them; we compute them ourselves (see metrics.ts). campaignId is the join key.
 */
const SP_CAMPAIGNS_REPORT_COLUMNS = [
  'campaignId',
  'impressions',
  'clicks',
  'cost',
  'sales1d', // attribution-windowed attributed sales; verify column id vs sandbox
] as const;

/** Terminal states of an async report. */
const REPORT_STATUS_COMPLETED = 'COMPLETED';
const REPORT_STATUS_FAILURE = 'FAILURE';
const REPORT_STATUS_CANCELLED = 'CANCELLED';

/** Poll tuning for the async report status loop. */
const REPORT_POLL_INTERVAL_MS = 5_000;
const REPORT_POLL_MAX_ATTEMPTS = 60; // ~5 min ceiling

interface RequestOptions {
  method?: string;
  captureSignal?: AbortSignal;
  /** Profile discovery is authenticated but does not require a profile scope. */
  omitProfileScope?: true;
  /** Path beginning with '/', appended to the Advertising API host. */
  path: string;
  query?: Record<string, string | string[] | undefined>;
  /** JSON body for POST/PUT requests; serialized with JSON.stringify. */
  body?: unknown;
  /**
   * Per-call vendored media type, sent as BOTH Content-Type and Accept. When
   * omitted, defaults to Accept: application/json (no Content-Type).
   */
  mediaType?: string;
}

interface CachedToken {
  accessToken: string;
  /** Absolute epoch ms at which we consider the token expired (skew applied). */
  expiresAt: number;
}

interface LwaTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

function buildUrl(
  host: string,
  path: string,
  query?: RequestOptions['query'],
): string {
  const url = new URL(`https://${host}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined) continue;
      url.searchParams.set(key, Array.isArray(value) ? value.join(',') : value);
    }
  }
  return url.toString();
}

export interface AdsApiClientOptions {
  /** Observability seam: called with each retry wait, so tests and sync logs
   *  can see throttling without stubbing timers. */
  onRetryDelay?: RetryDelayReporter;
}

export class AdsApiClient implements AdsClient {
  private readonly onRetryDelay: RetryDelayReporter | undefined;

  constructor(options: AdsApiClientOptions = {}) {
    this.onRetryDelay = options.onRetryDelay;
  }

  private cachedToken: CachedToken | null = null;
  private config?: AdsConfig;
  /** Coalesce concurrent refreshes so we don't hammer LWA on a cold cache. */
  private inFlightToken: Promise<string> | null = null;

  private getConfig(): AdsConfig {
    // The cached token and all pages read by this client share one config.
    return this.config ??= getAdsConfig();
  }

  private isFresh(token: CachedToken | null): token is CachedToken {
    return token !== null && Date.now() < token.expiresAt;
  }

  /**
   * Return a valid LWA access token, refreshing from cache when stale.
   * Concurrent callers share a single in-flight refresh.
   */
  private async getAccessToken(signal?: AbortSignal): Promise<string> {
    if (this.isFresh(this.cachedToken)) {
      return this.cachedToken.accessToken;
    }
    if (this.inFlightToken) {
      return this.inFlightToken;
    }
    this.inFlightToken = this.fetchAccessToken(signal).finally(() => {
      this.inFlightToken = null;
    });
    return this.inFlightToken;
  }

  private async fetchAccessToken(signal?: AbortSignal): Promise<string> {
    const config = this.getConfig();

    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: config.refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      // Request the campaign-management scope the v3 SP endpoints require.
      scope: ADS_LWA_SCOPE,
    });

    const res = await fetch(LWA_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
      signal,
      ...(signal ? { redirect: 'error' } : {}),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Ads LWA token exchange failed: ${res.status} ${res.statusText}${
          detail ? ` — ${detail}` : ''
        }`,
      );
    }

    const json = (await res.json()) as LwaTokenResponse;
    if (!json.access_token) {
      throw new Error('Ads LWA token exchange returned no access_token.');
    }

    this.cachedToken = {
      accessToken: json.access_token,
      expiresAt: Date.now() + json.expires_in * 1000 - EXPIRY_SKEW_MS,
    };
    return this.cachedToken.accessToken;
  }

  /**
   * Retrying request against the Advertising API host. All entity requests
   * carry the configured profile scope; profile discovery can omit it.
   */
  private async request<T>(opts: RequestOptions): Promise<T> {
    const config = this.getConfig();
    const url = buildUrl(config.host, opts.path, opts.query);
    const method = opts.method ?? 'GET';
    const hasBody = opts.body !== undefined;
    const serializedBody = hasBody ? JSON.stringify(opts.body) : undefined;

    // Per-call vendored media type (v3) governs BOTH Accept and Content-Type;
    // fall back to plain JSON when no media type is supplied.
    const accept = opts.mediaType ?? 'application/json';

    let lastError: unknown;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      opts.captureSignal?.throwIfAborted();
      // Refresh token each attempt in case a long backoff outlived the token.
      const accessToken = await this.getAccessToken(opts.captureSignal);

      const headers: Record<string, string> = {
        authorization: `Bearer ${accessToken}`,
        'Amazon-Advertising-API-ClientId': config.clientId,
        accept,
        'user-agent': USER_AGENT,
      };
      if (!opts.omitProfileScope) headers['Amazon-Advertising-API-Scope'] = config.profileId;
      // Only set Content-Type when we actually send a body.
      if (hasBody) {
        headers['content-type'] = opts.mediaType ?? 'application/json';
      }

      let res: Response;
      try {
        res = await fetch(url, {
          method,
          headers,
          body: serializedBody,
          cache: 'no-store',
          signal: opts.captureSignal,
          ...(opts.captureSignal ? { redirect: 'error' } : {}),
        });
      } catch (err) {
        opts.captureSignal?.throwIfAborted();
        // Network/transport error: retry while attempts remain.
        lastError = err;
        if (attempt < MAX_RETRIES) {
          // No response, so no Retry-After to honor: plain jittered backoff.
          await waitBeforeRetry(attempt, undefined, this.onRetryDelay);
          continue;
        }
        throw err;
      }

      if (res.ok) {
        return (await res.json()) as T;
      }

      // Transient HTTP failure: honor Amazon's Retry-After, else back off.
      if (isRetryable(res.status) && attempt < MAX_RETRIES) {
        await waitBeforeRetry(attempt, res.headers, this.onRetryDelay);
        continue;
      }

      // Non-retryable (4xx) or out of retries: fail without re-looping.
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Ads API ${method} ${opts.path} failed: ${res.status} ${
          res.statusText
        }${detail ? ` — ${detail}` : ''}`,
      );
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Ads API request failed after retries.');
  }

  async listCampaigns(): Promise<Campaign[]> {
    // Sponsored Products v3: POST /sp/campaigns/list with the vendored media
    // type, paginating via nextToken until exhausted. Each raw v3 campaign is
    // normalized through the pure parseV3Campaign mapper.
    // TODO: verify against sandbox.
    const campaigns: Campaign[] = [];
    let nextToken: string | undefined;

    do {
      const page = await this.request<V3CampaignListResponse>({
        method: 'POST',
        path: '/sp/campaigns/list',
        mediaType: SP_CAMPAIGN_V3_MEDIA_TYPE,
        body: {
          maxResults: LIST_PAGE_SIZE,
          stateFilter: { include: ['ENABLED', 'PAUSED', 'ARCHIVED'] },
          ...(nextToken ? { nextToken } : {}),
        },
      });

      for (const raw of page?.campaigns ?? []) {
        campaigns.push(parseV3Campaign(raw));
      }
      nextToken = page?.nextToken;
    } while (nextToken);

    return campaigns;
  }

  private async verifyCaptureAccount(expected: CaptureAccount, signal: AbortSignal) {
    const { profileId, useSandbox } = this.getConfig();
    const source = useSandbox ? 'sandbox' : 'production';
    if (profileId !== expected.profileId) throw new Error('Ads capture profile does not match the expected profile.');
    if (source !== expected.source) throw new Error('Ads capture environment does not match the expected environment.');
    if (!/^[1-9]\d*$/.test(profileId) || !Number.isSafeInteger(Number(profileId)) || !expected.sellerAccountId.trim()) {
      throw new Error('Ads capture requires an exact profile ID and an expected seller account.');
    }
    const profile = await this.request<AdsProfileResponse | null>({
      path: `/v2/profiles/${profileId}`,
      omitProfileScope: true,
      captureSignal: signal,
    });
    if (profile?.profileId !== Number(profileId) || profile.countryCode !== DEFAULT_MARKETPLACE.countryCode ||
        profile.currencyCode !== 'USD' || profile.accountInfo?.type !== 'seller' ||
        profile.accountInfo.id !== expected.sellerAccountId || profile.accountInfo.marketplaceStringId !== DEFAULT_MARKETPLACE.id) {
      throw new Error('Ads profile does not match the expected US seller account.');
    }
    return { profileId, source, marketplaceId: DEFAULT_MARKETPLACE.id, profile } as const;
  }

  /**
   * Read raw Sponsored Products membership pages for an approved US seller.
   * The result is transport evidence; an empty list is not a coverage verdict.
   * Keep raw profile and list responses in the isolated capture store.
   */
  async readMembershipPages(expected: CaptureAccount) {
    const signal = AbortSignal.timeout(120_000);
    const scope = await this.verifyCaptureAccount(expected, signal);
    const startedAt = new Date().toISOString();
    // Keep these sequential on the same client to share the token and avoid a
    // burst of requests against one profile.
    const campaigns = await this.readMembershipList('campaigns', signal);
    const adGroups = await this.readMembershipList('adGroups', signal);
    const productAds = await this.readMembershipList('productAds', signal);
    return {
      ...scope,
      stateFilter: MEMBERSHIP_STATES, startedAt, finishedAt: new Date().toISOString(),
      campaigns, adGroups, productAds,
    } as const;
  }

  /** Read a completed report that already exists. No report is created. */
  async readExistingProductReport(expected: CaptureAccount, report: ExpectedProductReport) {
    const { scope, metadata } = await this.readExistingReportMetadata(expected, report);
    return { ...scope, report: await captureExistingProductReport(metadata, { ...report, profileId: scope.profileId, marketplaceId: scope.marketplaceId }) };
  }

  async readExistingSearchTermReport(expected: CaptureAccount, report: ExpectedProductReport) {
    const { scope, metadata } = await this.readExistingReportMetadata(expected, report);
    return { ...scope, report: await captureExistingSearchTermReport(metadata, report) };
  }

  private async readExistingReportMetadata(expected: CaptureAccount, report: ExpectedProductReport) {
    assertExpectedProductReport(report);
    if (expected.source !== 'production') throw new Error('The verified report storage endpoint is production only.');
    const signal = AbortSignal.timeout(120_000);
    const scope = await this.verifyCaptureAccount(expected, signal);
    return { scope, metadata: await this.reportMetadata(report, signal) };
  }

  private reportMetadata(report: ExpectedProductReport, signal: AbortSignal) {
    return this.request<unknown>({
      method: 'GET',
      path: `/reporting/reports/${report.reportId}`,
      mediaType: REPORT_METADATA_MEDIA_TYPE,
      captureSignal: signal,
    });
  }

  /** One verified profile and deadline for all report and current configuration reads. */
  async readTargetReview(expected: CaptureAccount, reports: ExpectedProductReport[]) {
    assertTargetReports(reports);
    if (expected.source !== 'production') throw new Error('Production target reports required.');
    const signal = AbortSignal.timeout(90_000);
    const { profile } = await this.verifyCaptureAccount(expected, signal);
    if (profile.timezone !== REPORT_TIMEZONE) throw new Error('Unknown Ads calendar.');
    const history = [];
    for (const report of reports) {
      const metadata = await this.reportMetadata(report, signal);
      const file = await downloadTargetReport(metadata, report, signal);
      history.push(normalizeTargetReport(report, file.rows, file.generatedAt));
    }
    return { history, targets: await this.listCurrentTargets(signal), observedAt: new Date().toISOString() };
  }

  async readCurrentTargets(expected: CaptureAccount) {
    const signal = AbortSignal.timeout(90_000);
    await this.verifyCaptureAccount(expected, signal);
    return this.listCurrentTargets(signal);
  }

  // One PUT per positive resource. Never enter request()'s retry loop.
  async putBids(expected: CaptureAccount, rows: Choice[], signal: AbortSignal) {
    const config = this.getConfig();
    if (process.env.ADS_TARGET_BID_WRITES !== 'true' || expected.source !== 'production' ||
        config.useSandbox || config.profileId !== expected.profileId) throw Error('Bid writes disabled');
    if (!rows.length || rows.some(row => !isUsTargetBid(row.after))) throw Error('Invalid US target bid');
    const keyword = rows[0].kind === 'Keyword';
    const { collection, id, path, mediaType } = TARGET_LISTS[keyword ? 0 : 1];
    const ids = rows.map(row => row.key.split(':')[2]);
    const body = rows.map((row, i) => ({ [id]: ids[i], bid: row.after / 100 }));
    const token = await this.getAccessToken(signal);
    signal.throwIfAborted();
    const response = await fetch(buildUrl(config.host, path.replace('/list', '')), {
      method: 'PUT', signal, redirect: 'error', cache: 'no-store',
      headers: { authorization: 'Bearer ' + token, 'Amazon-Advertising-API-ClientId': config.clientId,
        'Amazon-Advertising-API-Scope': config.profileId, accept: mediaType, 'content-type': mediaType, 'user-agent': USER_AGENT },
      body: JSON.stringify({ [collection]: body }),
    });
    if (response.status !== 207) throw Error('Unconfirmed bid update');
    return indexedReceipts(await response.json(), collection, id, ids);
  }

  private async listCurrentTargets(signal: AbortSignal) {
    const filters = { stateFilter: { include: ['ENABLED', 'PAUSED'] } };
    const lists = { campaigns: [], adGroups: [], keywords: [], targetingClauses: [] } as TargetLists;
    for (const definition of [
      { ...MEMBERSHIP_LISTS.campaigns, collection: 'campaigns' },
      { ...MEMBERSHIP_LISTS.adGroups, collection: 'adGroups' },
      TARGET_LISTS[0], TARGET_LISTS[1],
    ] as const) {
      const pages = await this.readAdEntityPages(definition, filters, signal, 'target review', undefined, 50);
      lists[definition.collection] = pages.flatMap(page => (page as TargetLists)[definition.collection]);
    }
    return currentTargets(lists);
  }

  async readTargetEvidencePages(expected: CaptureAccount, groups: readonly TargetEvidenceGroup[]) {
    if (expected.source !== 'production' || groups.length === 0 || groups.length > 100 ||
        groups.some(group => !/^[1-9]\d*$/.test(group.campaignId) || !/^[1-9]\d*$/.test(group.adGroupId)) ||
        new Set(groups.map(group => group.adGroupId)).size !== groups.length) {
      throw new Error('Ads target evidence requires a bounded set of distinct production ad groups.');
    }
    const signal = AbortSignal.timeout(90_000);
    const scope = await this.verifyCaptureAccount(expected, signal);
    const campaigns = new Set(groups.map(group => group.campaignId));
    const adGroups = new Map(groups.map(group => [group.adGroupId, group.campaignId]));
    const lists: Partial<Record<TargetEvidenceCollection, unknown[]>> = {};
    for (const definition of TARGET_LISTS) {
      lists[definition.collection] = await this.readAdEntityPages(definition, {
        campaignIdFilter: { include: [...campaigns] },
        ...(!definition.campaignLevel && { adGroupIdFilter: { include: [...adGroups.keys()] } }),
        stateFilter: { include: ['ENABLED', 'PAUSED'] },
      }, signal, 'target evidence', row =>
        typeof row.campaignId === 'string' && campaigns.has(row.campaignId) &&
        (definition.campaignLevel || (typeof row.adGroupId === 'string' && adGroups.get(row.adGroupId) === row.campaignId)));
    }
    return { ...scope, observedAt: new Date().toISOString(), groups, lists };
  }

  private readMembershipList(entity: MembershipEntity, signal: AbortSignal): Promise<unknown[]> {
    return this.readAdEntityPages({ ...MEMBERSHIP_LISTS[entity], collection: entity },
      { stateFilter: { include: MEMBERSHIP_STATES } }, signal, 'membership');
  }

  private async readAdEntityPages(
    { path, mediaType, id, collection: entity }: { path: string; mediaType: string; id: string; collection: string },
    filters: Record<string, unknown>, signal: AbortSignal, label: string,
    inScope?: (row: Record<string, unknown>) => boolean,
    maxPages = Infinity,
  ): Promise<unknown[]> {
    const pages: unknown[] = [];
    const ids = new Set<string>();
    const tokens = new Set<string>();
    let nextToken: string | undefined;
    let total: number | undefined;
    do {
      if (pages.length >= maxPages) throw new Error('Ads list exceeds page limit.');
      const page = await this.request<Record<string, unknown> | null>({
        method: 'POST',
        path,
        mediaType,
        captureSignal: signal,
        body: {
          maxResults: LIST_PAGE_SIZE,
          ...filters,
          ...(nextToken ? { nextToken } : {}),
        },
      });
      const rows = page?.[entity];
      if (!page || !Array.isArray(rows)) throw new Error(`Ads ${label} response is missing its ${entity} list.`);
      if (rows.length > maxPages * LIST_PAGE_SIZE - ids.size) throw new Error('Ads list exceeds row limit.');
      for (const row of rows) {
        const identifier: unknown = row?.[id];
        if (typeof identifier !== 'string' || !identifier.trim() || ids.has(identifier)) {
          throw new Error(`Ads ${label} response has an invalid or repeated ${entity} identifier.`);
        }
        if (inScope && !inScope(row)) throw new Error(`Ads ${label} returned an out-of-scope ${entity} record.`);
        ids.add(identifier);
      }
      if (page.totalResults !== undefined) {
        const count = page.totalResults;
        if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 ||
            (total !== undefined && count !== total)) {
          throw new Error(`Ads ${label} total is invalid or changed for ${entity}.`);
        }
        total = count;
      }
      const token = page.nextToken;
      if (token !== undefined && (typeof token !== 'string' || !token.trim() || tokens.has(token) || rows.length === 0)) {
        throw new Error(`Ads ${label} pagination did not advance for ${entity}.`);
      }
      nextToken = token;
      if (nextToken) tokens.add(nextToken);
      pages.push(page);
    } while (nextToken);
    if (total !== undefined && ids.size !== total) throw new Error(`Ads ${label} count does not match the reported total for ${entity}.`);
    return pages;
  }

  /**
   * Real v3 reporting flow for campaign performance metrics — documented
   * skeleton. The shape below is the production path; the live network +
   * gunzip + parse leg is gated on sandbox verification (creds + a gzip
   * download primitive), so today it throws rather than fabricating data.
   *
   * BATCHED, never per-campaign: one async report covers ALL campaigns at once
   * (like the FBA ledger pull). Per-campaign report requests are explicitly
   * wrong here — they would N-multiply the report quota and miss the batched
   * attribution model.
   *
   * Flow (TODO: verify against sandbox):
   *   1. POST /reporting/reports with Content-Type
   *      `application/vnd.createasyncreportrequest.v3+json`, body carrying
   *      reportTypeId 'spCampaigns', a {startDate,endDate} range, groupBy
   *      ['campaign'], the columns (campaignId, impressions, clicks, cost,
   *      sales*), and format 'GZIP_JSON'. Returns a reportId.
   *   2. Poll GET /reporting/reports/{reportId} until status COMPLETED; bail
   *      loudly on FAILURE / CANCELLED (never return partial/fabricated rows).
   *   3. Download the GZIP from the returned `url`, gunzip, and JSON-parse.
   *   4. Map each row -> CampaignMetrics with absent metrics as null (UNKNOWN),
   *      NEVER 0. ACOS/ROAS stay computed downstream.
   */
  async getCampaignMetrics(
    _opts?: GetCampaignMetricsOptions,
  ): Promise<CampaignMetrics[]> {
    // Reference the report contract so it is type-checked even while gated.
    void {
      mediaType: CREATE_ASYNC_REPORT_MEDIA_TYPE,
      reportTypeId: SP_CAMPAIGNS_REPORT_TYPE_ID,
      columns: SP_CAMPAIGNS_REPORT_COLUMNS,
      groupBy: ['campaign'],
      format: 'GZIP_JSON',
      pollIntervalMs: REPORT_POLL_INTERVAL_MS,
      pollMaxAttempts: REPORT_POLL_MAX_ATTEMPTS,
      terminal: [
        REPORT_STATUS_COMPLETED,
        REPORT_STATUS_FAILURE,
        REPORT_STATUS_CANCELLED,
      ],
    };

    // TODO(creds): implement the create -> poll -> download(gunzip) -> parse
    // flow above once Advertising API creds + a gzip download primitive are
    // available and verified against the sandbox. Until then this is a hard
    // skeleton: it MUST NOT silently return [] or fabricated 0s (either would
    // read as "no spend / no sales" and corrupt ACOS/ROAS). Throw so a
    // mis-wired production path fails loud.
    throw new Error(
      'AdsApiClient.getCampaignMetrics: not implemented (gated on Advertising ' +
        'API creds + sandbox-verified v3 async reporting). Set ' +
        'AMAZON_USE_FAKE=true to use FakeAdsClient.',
    );
  }

  /**
   * Real v3 Sponsored Products campaign WRITE — documented skeleton.
   *
   * This is the highest-risk call in the app: it can pause/enable a campaign and
   * change its daily budget (stop ads / change spend). The production path is a
   *   PUT /sp/campaigns
   * with Content-Type/Accept `application/vnd.spCampaign.v3+json` and the
   * ClientId + Scope (profile) headers (all carried by `request()`), body:
   *   { campaigns: [{ campaignId, state?, budget?: { budget, budgetType } }] }
   * where our lowercase CampaignState maps to Amazon's uppercase enum and the
   * daily budget maps to a DAILY budget object.
   *
   * The live network leg is GATED on sandbox verification — a wrong write here
   * changes real spend. Until verified it MUST NOT silently no-op (that would
   * read as "applied" while nothing changed). It validates the input, builds the
   * exact request (type-checked below), then throws loud. // TODO(creds): verify
   * the endpoint/method/body against the sandbox, then send via `this.request`.
   */
  async updateCampaign(input: UpdateCampaignInput): Promise<void> {
    if (input.state === undefined && input.dailyBudget === undefined) {
      throw new Error(
        'AdsApiClient.updateCampaign: nothing to change (provide state and/or dailyBudget).',
      );
    }

    // Build the v3 update payload for ONE campaign. Map our lowercase state to
    // Amazon's uppercase enum; map dailyBudget to a DAILY budget object.
    const campaignUpdate: Record<string, unknown> = {
      campaignId: input.campaignId,
    };
    if (input.state !== undefined) {
      campaignUpdate.state = input.state.toUpperCase();
    }
    if (input.dailyBudget !== undefined) {
      campaignUpdate.budget = {
        budget: input.dailyBudget,
        budgetType: SP_BUDGET_TYPE_DAILY,
      };
    }

    // Reference the exact request contract so it stays type-checked while gated.
    // TODO(creds): replace this `void` with `await this.request(...)` once the
    // write is verified against the sandbox.
    void ({
      method: 'PUT',
      path: '/sp/campaigns',
      mediaType: SP_CAMPAIGN_V3_MEDIA_TYPE,
      body: { campaigns: [campaignUpdate] },
    } satisfies RequestOptions);

    throw new Error(
      'AdsApiClient.updateCampaign: not implemented (gated on sandbox-verified ' +
        'v3 Sponsored Products write — a real write changes live spend). Set ' +
        'AMAZON_USE_FAKE=true to use FakeAdsClient.',
    );
  }
}

// --- Sponsored Products v3 raw response shapes (partial; only what we map) ---

/** A single page of the v3 POST /sp/campaigns/list response. */
interface V3CampaignListResponse {
  campaigns?: unknown[];
  /** Present only while more pages remain. */
  nextToken?: string;
}
