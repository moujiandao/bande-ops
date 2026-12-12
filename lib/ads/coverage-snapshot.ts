import { productCoverage, type Coverage, type ProductAdMembership } from './coverage';

export type CoverageSnapshot =
  | { state: 'missing' | 'unavailable' | 'stale' }
  | { state: 'incomplete'; attemptAt?: string; lastCompleteAt?: string }
  | { state: 'current'; syncedAt: string; memberships: ProductAdMembership[] };

function validTimestamp(value: unknown, now: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp <= now ? value : undefined;
}

function knownState(value: unknown): boolean {
  return value === null || value === 'enabled' || value === 'paused' || value === 'archived';
}

function isMembership(value: unknown): value is ProductAdMembership {
  if (value === null || typeof value !== 'object') return false;
  const ad = value as Record<string, unknown>;
  return (ad.sku === null || (typeof ad.sku === 'string' && ad.sku.trim() !== '')) &&
    (ad.targeting === null || ad.targeting === 'automatic' || ad.targeting === 'manual') &&
    knownState(ad.campaignState) && knownState(ad.adGroupState) && knownState(ad.adState);
}

export function readCoverageSnapshot(value: unknown, now: number): CoverageSnapshot {
  if (value === null) return { state: 'missing' };
  if (typeof value !== 'object' || !value) return { state: 'unavailable' };
  const { status, synced_at, expires_at, memberships, last_complete_at } = value as Record<string, unknown>;
  if (status === 'incomplete') {
    const attemptAt = validTimestamp(synced_at, now);
    return { state: 'incomplete', attemptAt, lastCompleteAt: attemptAt
      ? validTimestamp(last_complete_at, Date.parse(attemptAt))
      : undefined };
  }
  if (status !== 'complete' || typeof synced_at !== 'string' || typeof expires_at !== 'string' ||
      !Array.isArray(memberships) || !memberships.every(isMembership)) return { state: 'unavailable' };
  if (memberships.length === 0) return { state: 'incomplete' };
  const synced = Date.parse(synced_at);
  const expires = Date.parse(expires_at);
  if (!Number.isFinite(synced) || !Number.isFinite(expires) || synced > now || expires <= synced) return { state: 'unavailable' };
  if (expires <= now) return { state: 'stale' };
  return { state: 'current', syncedAt: synced_at, memberships };
}

export function reviewCoverage(sku: string, excluded: boolean, snapshot: CoverageSnapshot) {
  const coverage: Coverage = snapshot.state === 'current' ? productCoverage(sku, snapshot.memberships, true) : 'unknown';
  const missing: Array<'automatic' | 'manual'> = [];
  if (!excluded && (coverage === 'manual' || coverage === 'neither')) missing.push('automatic');
  if (!excluded && (coverage === 'automatic' || coverage === 'neither')) missing.push('manual');
  return { coverage, missing };
}
