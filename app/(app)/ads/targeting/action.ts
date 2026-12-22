'use server';

import { requireOwner, requireUser } from '@/lib/auth/guard';
import { createAdminClient } from '@/lib/supabase/admin';
import { getDataSourceMode } from '@/lib/env/mode';
import { AdsApiClient } from '@/lib/ads/client';
import { DEFAULT_MARKETPLACE } from '@/lib/ads/types';
import { configuredMembershipAccount } from '@/lib/ads/membership-sync';
import { fakeTargetSource } from '@/lib/ads/fake-target-review';
import { targetKey, targetReview } from '@/lib/ads/target-review';
import { bidChoice, type Choice } from '@/lib/ads/bid-choice';
import { interpret, validateChoices, type Receipt } from '@/lib/ads/target-bids';
import type { SessionUser } from '@/lib/auth/types';

function session(user: SessionUser) {
  const db = createAdminClient();
  const fake = getDataSourceMode().ads === 'fake';
  const account = fake ? null : configuredMembershipAccount();
  if (!fake && (!account || getDataSourceMode().ads !== 'production')) throw Error('Invalid account');
  const scope = [DEFAULT_MARKETPLACE.id, account?.profileId ?? 'fake', account?.sellerAccountId].join(':');
  const client = new AdsApiClient();
  const enabled = fake || process.env.ADS_TARGET_BID_WRITES === 'true';

  async function synthetic(now: Date) {
    const source = fakeTargetSource(now);
    const { data, error } = await db.from('ads_fake_bids').select('*');
    if (error || !data) throw Error('Fake bids unavailable');
    for (const target of source.targets) {
      const saved = data.find(row => row.key === targetKey(target));
      if (saved) Object.assign(target, { bid: saved.cents, inherited: false });
    }
    return source;
  }

  async function review(extended: boolean) {
    const now = new Date();
    const configured = process.env.ADS_TARGETING_REPORTS;
    if (account && (!configured || configured.length > 4096)) throw Error('Missing reports');
    const source = account ? await client.readTargetReview(account, JSON.parse(configured!)) : await synthetic(now);
    return targetReview(source, now, extended);
  }

  async function current() {
    return account ? client.readCurrentTargets(account) : (await synthetic(new Date())).targets;
  }

  async function send(rows: Choice[], signal: AbortSignal): Promise<Receipt[]> {
    signal.throwIfAborted();
    if (account) return client.putBids(account, rows, signal);
    const { error } = await db.from('ads_fake_bids').upsert(rows.map(r => ({ key: r.key, cents: r.after }))).abortSignal(signal);
    if (error) throw Error('Fake update uncertain');
    return rows.map(() => 'success');
  }

  async function record(batch: string, phase: string, rows: Choice[]) {
    const { data, error } = await db.rpc('record_target_bids', {
      p_batch: batch, p_scope: scope, p_actor: user.id, p_email: user.email, p_phase: phase, p_rows: rows,
    });
    if (error || data !== true) throw Error('Audit unavailable');
  }
  return { db, scope, enabled, review, current, send, record };
}

export async function loadTargets(extended: boolean) {
  const user = await requireUser();
  try {
    const { db, scope, enabled, review } = session(user);
    let batch: string | undefined;
    if (user.role === 'owner' && enabled) {
      const { data } = await db.from('ads_bid_reviews').insert({ scope, actor: user.id, extended: extended === true }).select('id').single();
      if (!data) throw Error('Review unavailable');
      batch = data.id;
    }
    const result = await review(extended === true);
    if (batch) {
      const choices = result.rows.filter(row => row.proposal).map(bidChoice);
      const { error } = await db.from('ads_bid_reviews').update({ choices }).eq('id', batch);
      if (error) throw Error('Review unavailable');
    }
    return { ...result, batch };
  } catch {
    return null;
  }
}

export async function applyBids(batch: string, selected: Choice[]) {
  const user = await requireOwner();
  const { db, scope, enabled, review, current, send, record } = session(user);
  if (!enabled || typeof batch !== 'string') throw Error('Unavailable');
  const { data } = await db.from('ads_bid_reviews').select('extended').eq('scope', scope)
    .eq('actor', user.id).eq('id', batch).single();
  if (!data) throw Error('Review expired');
  const choices = validateChoices(await review(data.extended), selected);
  const signal = AbortSignal.timeout(30_000);
  await record(batch, 'intent', choices);
  const receipts = new Map<string, Receipt>();
  for (const keyword of [true, false]) {
    const group = choices.filter(c => (c.kind === 'Keyword') === keyword);
    if (!group.length) continue;
    try {
      const results = await send(group, signal);
      group.forEach((c, i) => receipts.set(c.key, results[i]));
    } catch {
      // A lost response is never retried. The committed intent remains until audited below.
      group.forEach(c => receipts.set(c.key, 'unknown'));
    }
  }
  const targets = await current().catch(() => []);
  const outcomes = choices.map(c => interpret(c, receipts.get(c.key) ?? 'unknown', targets));
  try {
    await record(batch, 'outcome', outcomes);
    return outcomes;
  } catch {
    return outcomes.map(row => ({ ...row, status: 'Unknown outcome. Audit unverified. Check holds' }));
  }
}

export async function heldBids() {
  const user = await requireOwner();
  return readHolds(session(user));
}

async function readHolds({ db, scope }: ReturnType<typeof session>) {
  const { data, error } = await db.from('ads_bid_claims').select('batch,choice,claimed,result')
    .eq('scope', scope).is('released', null);
  if (error || !data) throw Error('Cannot check holds');
  return data as { batch: string; choice: Choice; claimed: string; result: ReturnType<typeof interpret> | null }[];
}

export async function reconcileBids(batch: string) {
  const user = await requireOwner();
  const context = session(user);
  const pending = (await readHolds(context)).filter(h => h.batch === batch);
  if (!pending.length || pending.some(h => Date.now() - Date.parse(h.claimed) < 300_000)) {
    throw Error('No settled attempt');
  }
  const targets = await context.current();
  const rows = pending.map(h => interpret(h.choice, 'unknown', targets, true));
  await context.record(batch, 'reconcile', rows);
  return rows;
}
