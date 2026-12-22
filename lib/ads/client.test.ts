import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('./config', () => ({
  getAdsConfig: vi.fn(() => ({
    clientId: 'ads-client-id',
    clientSecret: 'ads-client-secret',
    refreshToken: 'ads-refresh-token',
    profileId: '123456789',
    useSandbox: true,
    host: 'ads.test',
  })),
}));

import { AdsApiClient } from './client';
import { getAdsConfig } from './config';

/** LWA token response, served for the token exchange that precedes each call. */
function tokenResponse(): Response {
  return new Response(
    JSON.stringify({ access_token: 'ads-access-token', expires_in: 3600 }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function response(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

/** Route the token exchange vs. the Advertising API call by URL. */
function routed(apiResponses: Response[]): ReturnType<typeof vi.fn> {
  const queue = [...apiResponses];
  return vi.fn((url: string | URL) => {
    if (String(url).includes('api.amazon.com')) {
      return Promise.resolve(tokenResponse());
    }
    return Promise.resolve(queue.shift() ?? response({ campaigns: [] }));
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AdsApiClient', () => {
  const expected = { profileId: '123456789', sellerAccountId: 'test-account', source: 'sandbox' } as const;

  it('rejects invalid or out-of-scope target queries before any request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const group = { adGroupId: '456', campaignId: '789' };
    const production = { ...expected, source: 'production' as const };
    const client = new AdsApiClient();
    for (const groups of [[], [group, group], [{ ...group, campaignId: 'all' }]]) {
      await expect(client.readTargetEvidencePages(production, groups)).rejects.toThrow('bounded set');
    }
    await expect(client.readTargetEvidencePages(expected, [group])).rejects.toThrow('production ad groups');
    await expect(client.readTargetEvidencePages(production, [group])).rejects.toThrow('expected environment');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stops target evidence on a production Profiles failure before listing targets', async () => {
    const config = vi.mocked(getAdsConfig);
    const original = config();
    config.mockClear();
    config.mockReturnValue({ ...original, useSandbox: false });
    try {
      const fetchMock = routed([new Response(null, { status: 403 })]);
      vi.stubGlobal('fetch', fetchMock);
      await expect(new AdsApiClient().readTargetEvidencePages(
        { ...expected, source: 'production' }, [{ adGroupId: '456', campaignId: '789' }],
      )).rejects.toThrow(/403/);
      expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
        '/auth/o2/token', '/v2/profiles/123456789',
      ]);
    } finally {
      config.mockReturnValue(original);
    }
  });

  it.each(['readExistingProductReport', 'readExistingSearchTermReport'] as const)('%s rejects invalid report scope before making any request', async method => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const client = new AdsApiClient();
    const account = { ...expected, source: 'production' as const };
    for (const report of [
      { reportId: '../../profiles', startDate: '2026-12-01', endDate: '2026-12-02' },
      { reportId: 'report', startDate: '2026-02-30', endDate: '2026-03-01' },
    ]) {
      await expect(client[method](account, report)).rejects.toThrow('valid expected date range');
    }
    const validReport = { reportId: 'report', startDate: '2026-11-15', endDate: '2026-11-21' };
    await expect(client[method](expected, validReport)).rejects.toThrow('production only');
    await expect(client[method](account, validReport)).rejects.toThrow('expected environment');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...expected, profileId: '987654321' }, 'expected profile'],
    [{ ...expected, source: 'production' as const }, 'expected environment'],
    [{ ...expected, sellerAccountId: ' ' }, 'expected seller account'],
  ] as const)('rejects mismatched membership scope before making any request', async (account, message) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(new AdsApiClient().readMembershipPages(account)).rejects.toThrow(message);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stops on a Profiles HTTP failure without requesting any membership pages', async () => {
    vi.mocked(getAdsConfig).mockClear();
    const fetchMock = routed([new Response(null, { status: 403 })]);
    vi.stubGlobal('fetch', fetchMock);
    await expect(new AdsApiClient().readMembershipPages(expected)).rejects.toThrow(/403/);
    const requests = fetchMock.mock.calls.filter((call) => !String(call[0]).includes('api.amazon.com'));
    expect(requests).toHaveLength(1);
    expect(getAdsConfig).toHaveBeenCalledTimes(1);
    const [url, options] = requests[0] as [URL, RequestInit];
    expect(new URL(url).pathname).toBe('/v2/profiles/123456789');
    expect(options.method).toBe('GET');
    expect(options.headers).toMatchObject({ 'Amazon-Advertising-API-ClientId': 'ads-client-id' });
    expect(options.headers).not.toHaveProperty('Amazon-Advertising-API-Scope');
  });

  it('sends a descriptive User-Agent to the Advertising API', async () => {
    const fetchMock = routed([response({ campaigns: [] })]);
    vi.stubGlobal('fetch', fetchMock);

    await new AdsApiClient().listCampaigns();

    const apiCall = fetchMock.mock.calls.find(
      (call) => !String(call[0]).includes('api.amazon.com'),
    ) as [string, RequestInit];
    const headers = apiCall[1].headers as Record<string, string>;
    expect(headers['user-agent']).toMatch(/^bande-ops\/\d+\.\d+\.\d+ /);
  });

  it('gives up after MAX_RETRIES and throws rather than swallowing the failure', async () => {
    const fetchMock = vi.fn((url: string | URL) => {
      if (String(url).includes('api.amazon.com')) {
        return Promise.resolve(tokenResponse());
      }
      // retry-after: 0 keeps the waits instant while still exercising the loop.
      return Promise.resolve(
        new Response('still throttled', {
          status: 429,
          headers: { 'retry-after': '0' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(new AdsApiClient().listCampaigns()).rejects.toThrow(/429/);

    const apiCalls = fetchMock.mock.calls.filter(
      (call) => !String(call[0]).includes('api.amazon.com'),
    );
    // One initial attempt plus MAX_RETRIES (3) retries.
    expect(apiCalls).toHaveLength(4);
  });

  it('waits the Retry-After interval before retrying a throttled request', async () => {
    const throttled = new Response('slow down', {
      status: 429,
      headers: { 'retry-after': '2' },
    });
    const fetchMock = routed([throttled, response({ campaigns: [] })]);
    const delays: number[] = [];
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();

    try {
      const pending = new AdsApiClient({
        onRetryDelay: (ms) => delays.push(ms),
      }).listCampaigns();
      await vi.advanceTimersByTimeAsync(2000);
      await pending;
    } finally {
      vi.useRealTimers();
    }

    expect(delays).toEqual([2000]);
  });
});

it.each([
  ['Automatic', 'targets', 'targetingClauses', 'targetId', 'TargetingClause'],
  ['Keyword', 'keywords', 'keywords', 'keywordId', 'Keyword'],
] as const)('sends one scoped %s PUT without retrying transport loss', async (kind, path, collection, id, media) => {
  const account = { source: 'production' as const, profileId: '123456789', sellerAccountId: 'seller' };
  const client = new AdsApiClient();
  vi.mocked(getAdsConfig).mockReturnValueOnce({ ...getAdsConfig(), host: 'advertising-api.amazon.com', useSandbox: false });
  const fetch = vi.fn().mockResolvedValueOnce(tokenResponse()).mockRejectedValue(Error('lost'));
  vi.stubGlobal('fetch', fetch);
  const signal = AbortSignal.timeout(5000);
  const rows = [{ kind, key: '1:10:100', before: 95, after: 62, inherited: kind === 'Automatic' }];
  try {
    vi.stubEnv('ADS_TARGET_BID_WRITES', undefined);
    await expect(client.putBids(account, rows, signal)).rejects.toThrow('disabled');
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv('ADS_TARGET_BID_WRITES', 'true');
    await expect(client.putBids(account, rows, signal)).rejects.toThrow('lost');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]).toEqual(['https://advertising-api.amazon.com/sp/' + path, expect.objectContaining({
      signal, redirect: 'error', method: 'PUT', headers: expect.objectContaining({
        'Amazon-Advertising-API-Scope': account.profileId, 'content-type': 'application/vnd.sp' + media + '.v3+json',
      }), body: JSON.stringify({ [collection]: [{ [id]: '100', bid: 0.62 }] }),
    })]);
  } finally { vi.unstubAllEnvs(); }
});
