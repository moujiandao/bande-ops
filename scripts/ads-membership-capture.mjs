/**
 * Local-only capture using the existing Ads client and a fresh, networkless
 * Supabase Postgres container. Run under Node's react-server condition.
 * --capture-search-report reads a completed report using ADS_CAPTURE_SEARCH_REPORT_ID,
 * ADS_CAPTURE_SEARCH_REPORT_START and ADS_CAPTURE_SEARCH_REPORT_END.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'vite';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const image = 'public.ecr.aws/supabase/postgres:17.11.0.004';
const label = 'bande-ops.ads-capture';
// Child commands must not inherit Amazon credentials or Docker overrides.
const childEnv = { PATH: process.env.PATH, HOME: process.env.HOME };

async function docker(args, input) {
  const command = exec('docker', args, { env: childEnv, timeout: 120_000, maxBuffer: 256 * 1024 });
  if (input !== undefined) {
    command.child.stdin.on('error', () => {});
    command.child.stdin.end(input);
  }
  const result = await command;
  return result.stdout.trim();
}

async function prepareCapture() {
  const context = await docker(['context', 'show']);
  const endpoint = await docker(['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}']);
  if (!endpoint.startsWith('unix://')) throw new Error('Capture requires a local Docker socket.');
  const id = randomUUID();
  const run = (args, input) => docker(['--context', context, ...args], input);
  const container = await run([
    'run', '--detach', '--pull=never', '--network=none', '--name', `bande-ads-capture-${id}`,
    '--label', `${label}=${id}`, '--env', 'PGDATA=/var/lib/postgresql/data',
    '--env', 'POSTGRES_HOST_AUTH_METHOD=trust', image, 'postgres', '-c', 'listen_addresses=',
    '-c', 'log_min_error_statement=panic', '-c', 'log_error_verbosity=terse',
  ]);
  const confirm = async () => {
    const [info] = JSON.parse(await run(['inspect', container]));
    if (info.Id !== container || info.Config.Image !== image || info.Config.Labels[label] !== id ||
        info.HostConfig.NetworkMode !== 'none' || Object.keys(info.HostConfig.PortBindings ?? {}).length !== 0 ||
        info.Mounts.some(mount => mount.Type === 'bind')) {
      throw new Error('Capture database identity or isolation could not be verified.');
    }
  };
  try {
    await confirm();
    for (let i = 0; i < 60; i++) {
      try {
        // Ensure the final server is running, not the transient init server.
        await run(['exec', container, 'sh', '-c', 'test "$(head -n 1 "$PGDATA/postmaster.pid")" = 1 && pg_isready -U postgres']);
        break;
      } catch {
        if (i === 59) throw new Error('Isolated capture database did not become ready.');
        await delay(1_000);
      }
    }
    const sql = (statement) => run(['exec', '-i', container, 'psql', '-XqAt', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], statement);
    await sql('create schema capture; create table capture.ads_response (recorded_at timestamptz default now(), payload jsonb not null);');
    return {
      id: container,
      dispose: () => run(['rm', '-fv', container]),
      async store(capture) {
        await confirm();
        const encoded = Buffer.from(JSON.stringify(capture), 'utf8').toString('base64');
        const count = await sql(`begin;
create temporary table input (encoded text);
copy input from stdin;
${encoded}
\\.
insert into capture.ads_response(payload)
  select convert_from(decode(encoded, 'base64'), 'UTF8')::jsonb from input;
select count(*) = 1 and bool_and(payload = (select convert_from(decode(encoded, 'base64'), 'UTF8')::jsonb from input))
  from capture.ads_response;
commit;`);
        if (count !== 't') throw new Error('Capture did not round-trip exactly one record.');
      },
    };
  } catch (error) {
    await run(['rm', '-fv', container]).catch(() => {});
    throw error;
  }
}

async function main() {
  if (!process.execArgv.includes('--conditions=react-server')) throw new Error('Run with --conditions=react-server.');
  const [mode, ...extra] = process.argv.slice(2);
  if (extra.length || !['--check-isolation', '--capture', '--capture-report', '--capture-search-report', '--capture-targets'].includes(mode)) {
    throw new Error('Choose --check-isolation, --capture, --capture-report, --capture-search-report or --capture-targets.');
  }
  let server;
  let sink;
  let retain = false;
  let stage = 'validating arguments';
  try {
    const live = mode !== '--check-isolation';
    const searchReport = mode === '--capture-search-report';
    const reportPrefix = searchReport ? 'ADS_CAPTURE_SEARCH_REPORT' : 'ADS_CAPTURE_REPORT';
    const report = searchReport || mode === '--capture-report' ? {
      reportId: process.env[`${reportPrefix}_ID`]?.trim(),
      startDate: process.env[`${reportPrefix}_START`]?.trim(),
      endDate: process.env[`${reportPrefix}_END`]?.trim(),
    } : null;
    const groups = mode === '--capture-targets' ? JSON.parse(process.env.ADS_CAPTURE_TARGET_GROUPS ?? 'null') : null;
    if (mode === '--capture-targets' && !Array.isArray(groups)) throw new Error('Set the authorized ad groups.');
    const profileId = process.env.ADS_CAPTURE_EXPECTED_PROFILE_ID?.trim();
    const sellerAccountId = process.env.ADS_CAPTURE_EXPECTED_SELLER_ID?.trim();
    if (live) {
      if (!profileId || !sellerAccountId) throw new Error('Set the independent expected Ads profile and seller account.');
      for (const key of ['ADS_CLIENT_ID', 'ADS_CLIENT_SECRET', 'ADS_REFRESH_TOKEN', 'ADS_PROFILE_ID']) {
        if (!process.env[key]?.trim()) throw new Error('Approved Ads credentials are missing.');
      }
      if (report && (!report.reportId || !report.startDate || !report.endDate)) {
        throw new Error('Set an existing Ads report ID and the expected report dates.');
      }
    }
    stage = 'loading the existing Ads client';
    server = await createServer({
      root, configFile: false, envDir: false, logLevel: 'silent',
      server: { middlewareMode: true, watch: null, hmr: false },
      resolve: { alias: { '@': root.replace(/\/$/, '') } },
      ssr: { resolve: { externalConditions: ['node', 'react-server'] } },
    });
    const { AdsApiClient } = await server.ssrLoadModule('/lib/ads/client.ts');
    if (typeof AdsApiClient !== 'function') throw new Error('Could not load the Ads client.');
    if (live) {
      stage = 'verifying the configured Ads mode and profile';
      const { getDataSourceMode } = await server.ssrLoadModule('/lib/env/mode.ts');
      if (getDataSourceMode().ads !== 'production' || profileId !== process.env.ADS_PROFILE_ID?.trim()) {
        throw new Error('The configured Ads mode or profile differs from the authorized scope.');
      }
    }
    if (report) {
      stage = 'validating the existing report ID and dates';
      const { assertExpectedProductReport } = await server.ssrLoadModule('/lib/ads/product-report-capture.ts');
      assertExpectedProductReport(report);
    }
    stage = 'preparing the isolated database';
    sink = await prepareCapture();
    if (!live) {
      await sink.store({ localIsolationCheck: true });
      console.log('Verified a local, networkless Supabase Postgres capture and read-back.');
      return;
    }
    const account = { profileId, sellerAccountId, source: 'production' };
    stage = groups ? 'reading and storing scoped Ads targets' : report
      ? 'reading and storing the existing scoped Ads report' : 'reading and storing the scoped Ads membership pages';
    const client = new AdsApiClient();
    let kind = 'membership';
    let payload;
    if (groups) {
      kind = 'draft-targets';
      payload = await client.readTargetEvidencePages(account, groups);
    } else if (report) {
      kind = searchReport ? 'search-term-report' : 'advertised-product-report';
      payload = searchReport ? await client.readExistingSearchTermReport(account, report) : await client.readExistingProductReport(account, report);
    } else {
      payload = await client.readMembershipPages(account);
    }
    await sink.store({ kind, payload });
    retain = true;
    console.log(`Stored one Ads capture in isolated container ${sink.id}.`);
  } catch {
    // A failed provider response can contain account metadata.
    throw new Error(`Ads capture stopped while ${stage}. Raw provider data was not printed.`);
  } finally {
    try {
      if (sink && !retain) await sink.dispose();
    } finally {
      await server?.close();
    }
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
