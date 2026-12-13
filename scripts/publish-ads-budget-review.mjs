/**
 * Replay one reconciled campaign from existing Ads captures into local Supabase.
 *
 * node --conditions=react-server scripts/publish-ads-budget-review.mjs \
 *   --check MEMBERSHIP_CONTAINER REPORT_CONTAINER API_CAMPAIGN CONSOLE_CAMPAIGN \
 *   REPORT_ID RECONCILIATION_SAMPLE EVIDENCE_SAMPLE
 *
 * Use --publish and append the disposable local Supabase workdir to write.
 * --check-search-terms and --publish-search-terms use the same campaign/date
 * verification, but stage the saved Console search terms instead of budget.
 * EVIDENCE_SAMPLE names the budget observation or Console search-term capture.
 * For a complete Console capture, set ADS_CAPTURE_SEARCH_REPORT_CONTAINER and
 * ADS_CAPTURE_SEARCH_REPORT_ID to cross-check and publish the retained API report.
 * Requires the configured Ads profile and independent expected profile/seller IDs.
 * Captures and the campaign crosswalk must already exist in networkless Supabase.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const exec = promisify(execFile);
const childEnv = { PATH: process.env.PATH, HOME: process.env.HOME };
const IMAGE = 'public.ecr.aws/supabase/postgres:17.11.0.004';

function required(value, pattern) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('Missing or invalid scoped input.');
  return value;
}

let stage = 'validating arguments and scope';

async function main() {
  const [mode, membershipId, reportContainerId, campaignId, consoleCampaignId, reportId, reportSample, evidenceSample, workdir, ...rest] = process.argv.slice(2);
  const searchTerms = mode === '--check-search-terms' || mode === '--publish-search-terms';
  const checkOnly = mode === '--check' || mode === '--check-search-terms';
  if (rest.length || !['--check', '--publish', '--check-search-terms', '--publish-search-terms'].includes(mode) || !process.execArgv.includes('--conditions=react-server')) {
    throw new Error('Expected check or publish with explicitly scoped source and local destination.');
  }
  required(membershipId, /^[a-f0-9]{64}$/);
  required(reportContainerId, /^[a-f0-9]{64}$/);
  required(campaignId, /^[1-9]\d{0,29}$/);
  required(consoleCampaignId, /^[A-Z0-9]{1,80}$/);
  required(reportId, /^[a-zA-Z0-9_-]{1,128}$/);
  required(reportSample, /^[a-z0-9-]{1,80}$/);
  required(evidenceSample, /^[a-z0-9-]{1,80}$/);
  const searchReportContainer = process.env.ADS_CAPTURE_SEARCH_REPORT_CONTAINER;
  const searchReportId = process.env.ADS_CAPTURE_SEARCH_REPORT_ID;
  if (searchReportContainer || searchReportId) {
    if (!searchTerms) throw new Error('API Search term inputs require a search-term mode.');
    required(searchReportContainer, /^[a-f0-9]{64}$/);
    required(searchReportId, /^[a-zA-Z0-9_-]{1,128}$/);
  }
  const profileId = required(process.env.ADS_CAPTURE_EXPECTED_PROFILE_ID, /^[1-9]\d{0,29}$/);
  const sellerAccountId = required(process.env.ADS_CAPTURE_EXPECTED_SELLER_ID, /^[A-Z0-9]{1,80}$/);
  if (profileId !== process.env.ADS_PROFILE_ID) throw new Error('Profile differs from configured scope.');

  const docker = async (args, input) => {
    const call = exec('docker', args, { env: childEnv, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 });
    if (input !== undefined) {
      call.child.stdin.on('error', () => {});
      call.child.stdin.end(input);
    }
    return (await call).stdout;
  };
  const context = (await docker(['context', 'show'])).trim();
  const host = (await docker(['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}'])).trim();
  if (!host.startsWith('unix://')) throw new Error('A local Docker socket is required.');
  const run = (args, input) => docker(['--context', context, ...args], input);
  const inspect = async id => JSON.parse(await run(['inspect', '--type', 'container', id]))[0];
  const psql = (container, sql) => run(['exec', '-i', container, 'psql', '-XqAt', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], sql);
  async function confirmCapture(id) {
    const info = await inspect(id);
    if (info.Id !== id || !info.State.Running || info.Config.Image !== IMAGE ||
        !info.Config.Labels['bande-ops.ads-capture'] || info.HostConfig.NetworkMode !== 'none' ||
        Object.keys(info.HostConfig.PortBindings ?? {}).length || info.Mounts.some(mount => mount.Type === 'bind')) {
      throw new Error('Source is not an isolated capture.');
    }
  }

  await Promise.all([membershipId, reportContainerId, searchReportContainer].filter(Boolean).map(confirmCapture));
  const load = async (id, sql) => JSON.parse(await psql(id, sql));
  stage = 'reading isolated source records';
  const [membership, capture, reconciliation, consoleEvidence, crosswalk, searchArchive] = await Promise.all([
    load(membershipId, "select payload->'payload' from capture.ads_response where payload->>'kind'='membership';"),
    searchTerms ? null : load(reportContainerId, "select payload->'payload' from capture.ads_response where payload->>'kind'='advertised-product-report';"),
    load(reportContainerId, `select comparator_evidence from capture.seller_console_comparison where sample='${reportSample}';`),
    searchTerms ? null : load(reportContainerId, `select evidence from capture.seller_console_budget_reference where sample='${evidenceSample}';`),
    load(reportContainerId, `select payload->'payload' from capture.ads_response
      where payload->>'kind'='console-campaign-crosswalk' and payload->>'sample'='${reportSample}';`),
    searchTerms ? load(reportContainerId, `select jsonb_build_object('observedAt',recorded_at,'capture',payload->'payload')
      from capture.ads_response where payload->>'kind'='console-search-term-sample' and payload->>'sample'='${evidenceSample}';`) : null,
  ]);

  stage = 'validating campaign, report and Console evidence';
  const server = await createServer({
    configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false },
    resolve: { alias: { '@': process.cwd() } },
    ssr: { resolve: { externalConditions: ['node', 'react-server'] } },
  });
  let snapshot;
  try {
    const { stageCapturedBudget, BudgetEvidenceError } = await server.ssrLoadModule('/lib/ads/budget-publisher.ts');
    const input = {
      account: { profileId, sellerAccountId, source: 'production' },
      membership, capture, consoleEvidence, reconciliation, crosswalk,
      selection: { campaignId, consoleCampaignId, reportId }, now: Date.now(),
    };
    try {
      if (searchTerms) {
        const { stageObservedSearchTerms } = await server.ssrLoadModule('/lib/ads/search-term-capture.ts');
        const searchInput = { ...input, archive: searchArchive };
        snapshot = stageObservedSearchTerms(searchInput);
        if (searchArchive.capture.totals !== undefined) {
          const { reconcileCompleteSearchTerms } = await server.ssrLoadModule('/lib/ads/search-term-reconciliation.ts');
          const [dateCheck, report] = await Promise.all([
            load(reportContainerId, "select payload->'payload' from capture.ads_response where payload->>'kind'='console-search-term-date-check';"),
            load(reportContainerId, "select payload->'payload' from capture.ads_response where payload->>'kind'='advertised-product-report';"),
          ]);
          const full = { archive: searchArchive, dateCheck, snapshot, capture: report, receipt: crosswalk, now: input.now };
          const verified = reconcileCompleteSearchTerms(full);
          snapshot = {
            ...snapshot,
            performance_totals: verified.totals,
            terms: snapshot.terms.map((term, index) => ({ ...term, performance: verified.performance[index] })),
          };
          if (checkOnly) {
            const corrupt = structuredClone(searchArchive);
            corrupt.capture.rows[0].spend = '$1000000.00';
            assert.throws(() => reconcileCompleteSearchTerms({ ...full, archive: corrupt }), /do not reconcile/);
            assert.throws(() => reconcileCompleteSearchTerms({
              ...full, snapshot: { ...snapshot, captured_rows: snapshot.captured_rows - 1 },
            }), /complete, scope-matched/);
            for (const generatedAt of ['2026-12-12T12:00:00', new Date(input.now + 86_400_000).toISOString()]) {
              const invalidReport = structuredClone(report);
              invalidReport.report.metadata.generatedAt = generatedAt;
              assert.throws(() => reconcileCompleteSearchTerms({ ...full, capture: invalidReport }), /mature, scope-matched/);
            }
          }
        }
        if (checkOnly) {
          const { isSearchTermTotal } = await server.ssrLoadModule('/lib/ads/search-term-observations.ts');
          const pinnedRows = searchArchive.capture.rows.filter(row =>
            isSearchTermTotal(row.customerSearchTerm, row.target, searchArchive.capture.totalRows));
          assert.equal(snapshot.captured_rows, searchArchive.capture.rows.length - pinnedRows.length);
          assert.equal(snapshot.terms.some(row => isSearchTermTotal(row.term, row.target, snapshot.total_rows)), false);
          const wrongGroup = { ...crosswalk, consoleAdGroupId: crosswalk.consoleAdGroupId + '0' };
          assert.throws(() => stageObservedSearchTerms({ ...searchInput, crosswalk: wrongGroup }), /reviewed ad group/);
          assert.equal(snapshot.terms.some(term =>
            Object.keys(term).some(key => !['placementAsin', 'term', 'target', 'performance'].includes(key))), false);
          const placementIndex = searchArchive.capture.rows.findIndex(row => row.productUrl);
          if (placementIndex >= 0) {
            const unbound = structuredClone(searchArchive);
            const placement = unbound.capture.rows[placementIndex];
            const wrongAsin = placement.customerSearchTerm === 'B000000000' ? 'B000000001' : 'B000000000';
            for (const path of [
              `https://www.amazon.com/dp/${wrongAsin}`,
              `https://www.amazon.com/unrelated/dp/${placement.customerSearchTerm}`,
              `https://example.com/dp/${placement.customerSearchTerm}`,
            ]) {
              placement.productUrl = path;
              assert.throws(() => stageObservedSearchTerms({ ...searchInput, archive: unbound }), /does not match its Amazon product link/);
            }
          }
        }
        if (searchReportContainer) {
          if (!snapshot.performance_totals) throw new Error('API reconciliation needs complete verified Console evidence.');
          const { stageReconciledSearchTermReport } = await server.ssrLoadModule('/lib/ads/search-term-reconciliation.ts');
          const apiReport = await load(searchReportContainer,
            "select payload->'payload' from capture.ads_response where payload->>'kind'='search-term-report';");
          const apiInput = { capture: apiReport, reportId: searchReportId, snapshot, sellerAccountId, now: input.now };
          snapshot = stageReconciledSearchTermReport(apiInput);
          if (checkOnly) {
            const filtered = structuredClone(apiReport);
            filtered.report.metadata.configuration.filters = [{ field: 'keywordType', values: ['EXACT'] }];
            assert.throws(() => stageReconciledSearchTermReport({ ...apiInput, capture: filtered }), /unfiltered/);
            assert.throws(() => stageReconciledSearchTermReport({ ...apiInput,
              snapshot: { ...apiInput.snapshot, ad_group_id: apiInput.snapshot.ad_group_id + '0' },
            }), /every term/);
            const changed = structuredClone(apiInput.snapshot);
            changed.terms[0].performance.spendCents++;
            assert.throws(() => stageReconciledSearchTermReport({ ...apiInput, snapshot: changed }), /every term/);
            const differentWord = structuredClone(apiInput.snapshot);
            const term = differentWord.terms.find(row => /[a-z]/i.test(row.term));
            if (term) {
              term.term = term.term.replace(/[a-z]/gi, char => String.fromCodePoint(char.codePointAt(0) + 0xfee0));
              assert.throws(() => stageReconciledSearchTermReport({ ...apiInput, snapshot: differentWord }), /matching terms|every term/);
            }
          }
        }
      } else {
        snapshot = stageCapturedBudget(input);
      }
      if (mode === '--check') {
        const differentConsole = consoleCampaignId + '0';
        const changedReport = capture.report.compressedBase64.replace(/^[A-Za-z0-9]/, char => char === 'A' ? 'B' : 'A');
        const probes = [
          { ...input, selection: { ...input.selection, consoleCampaignId: differentConsole },
            consoleEvidence: { ...consoleEvidence, campaignReference: differentConsole } },
          { ...input, capture: { ...capture, report: { ...capture.report, compressedBase64: changedReport } } },
        ];
        for (const probe of probes) {
          let rejected = false;
          try {
            stageCapturedBudget(probe);
          } catch (error) {
            if (!(error instanceof BudgetEvidenceError)) throw error;
            rejected = true;
          }
          if (!rejected) throw new Error('The changed capture was accepted.');
        }

        const { captureExistingProductReport, captureExistingSearchTermReport } = await server.ssrLoadModule('/lib/ads/product-report-capture.ts');
        const { metadata } = capture.report;
        const expected = { reportId, startDate: metadata.startDate, endDate: metadata.endDate, profileId,
          marketplaceId: membership.marketplaceId };
        const fetch = globalThis.fetch;
        let downloaded = false;
        globalThis.fetch = async () => {
          downloaded = true;
          throw new Error('Unexpected download in offline scope test.');
        };
        try {
          for (const filters of [[{ field: 'campaignStatus', values: ['ENABLED'] }], { campaignStatus: 'ENABLED' }]) {
            const filtered = { ...metadata, configuration: { ...metadata.configuration, filters } };
            const changed = { ...input, capture: { ...capture, report: { ...capture.report, metadata: filtered } } };
            assert.throws(() => stageCapturedBudget(changed), /filtered Ads report/);
            await assert.rejects(captureExistingProductReport(filtered, expected), /filtered Ads report/);
          }
          await assert.rejects(captureExistingSearchTermReport(metadata, expected), /expected Sponsored Products type/);
          assert.equal(downloaded, false);
        } finally {
          globalThis.fetch = fetch;
        }
      }
    } catch (error) {
      if (error instanceof BudgetEvidenceError) console.error(error.message);
      throw error;
    }
  } finally {
    await server.close();
  }
  if (checkOnly) {
    console.log(searchReportContainer ? 'Verified scoped API Search term evidence against each Console term and rejected changed inputs.'
      : searchTerms ? 'Verified scoped Console search-term evidence and rejected a mismatched group.'
      : 'Verified one scoped campaign. Rejected changed Console scope, report bytes, filters and an incorrect report type.');
    return;
  }

  // Target only the explicitly disposable local CLI project. Never use a
  // Supabase URL, project ref, DB connection string, or cloud credentials.
  stage = 'verifying the isolated destination';
  const localWorkdir = await realpath(required(workdir, /^\/(?:private\/)?tmp\/bande-ads-supabase\.[A-Za-z0-9]+$/));
  const project = 'bande-ads-review-test';
  const config = await readFile(join(localWorkdir, 'supabase', 'config.toml'), 'utf8');
  if (!new RegExp(`^project_id = "${project}"$`, 'm').test(config)) throw new Error('Unexpected isolated project.');
  const target = await inspect(`supabase_db_${project}`);
  const labels = target.Config.Labels;
  if (!target.State.Running || target.Config.Image !== IMAGE ||
      labels['com.supabase.cli.project'] !== project || labels['com.docker.compose.project'] !== project ||
      await realpath(labels['com.supabase.cli.workdir']) !== localWorkdir ||
      target.HostConfig.NetworkMode !== `supabase_network_${project}`) {
    throw new Error('Destination is not the isolated local project.');
  }

  stage = 'publishing and checking the stored snapshot';
  const encoded = Buffer.from(JSON.stringify(snapshot)).toString('base64');
  const table = searchTerms ? 'public.ads_search_term_observations' : 'public.ads_budget_review_snapshots';
  const identity = searchTerms ? 'marketplace_id,profile_id,ad_group_id,start_date,end_date' : 'marketplace_id,profile_id,source';
  const update = searchTerms ? `observed_at=excluded.observed_at, source=excluded.source,
    captured_rows=excluded.captured_rows, total_rows=excluded.total_rows, terms=excluded.terms,
    performance_totals=excluded.performance_totals
    where excluded.campaign_id=previous.campaign_id and (
      (excluded.source='ads-api' and previous.source='ads-console') or (
        excluded.source=previous.source and excluded.observed_at>previous.observed_at
      ) or (
        excluded.source=previous.source and excluded.observed_at=previous.observed_at and
        previous.performance_totals is null and excluded.performance_totals is not null and
        previous.captured_rows=excluded.captured_rows and previous.total_rows=excluded.total_rows and
        previous.terms=(select jsonb_agg(element-'performance' order by position)
          from jsonb_array_elements(excluded.terms) with ordinality as entries(element,position))
      )
    )` :
    `status=excluded.status, start_date=excluded.start_date, end_date=excluded.end_date, currency=excluded.currency,
    attribution_basis=excluded.attribution_basis, window_closed_at=excluded.window_closed_at, mature_after=excluded.mature_after,
    synced_at=excluded.synced_at, expires_at=excluded.expires_at, campaigns=excluded.campaigns
    where excluded.synced_at > previous.synced_at and excluded.end_date >= previous.end_date`;
  const result = await psql(target.Id, `begin;
set local role service_role;
create temporary table incoming on commit drop as
  select * from jsonb_populate_record(null::${table},convert_from(decode('${encoded}','base64'),'utf8')::jsonb);
insert into ${table} as previous
  select * from incoming
  on conflict (${identity}) do update set ${update};
select case when exists (select 1 from incoming x join ${table} s
  using (${identity}) where to_jsonb(x)=to_jsonb(s))
  then 'verified' else 'unchanged' end;
commit;`);
  if (result.trim() !== 'verified') throw new Error('A different equal or newer snapshot already exists.');
  console.log(searchTerms ? 'Published and verified scoped search-term observations in isolated Supabase.'
    : 'Published and verified one campaign in isolated Supabase.');
}

main().catch(() => {
  console.error(`Budget publication stopped while ${stage}. Raw account evidence was not emitted.`);
  process.exitCode = 1;
});
