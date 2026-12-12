import { productCoverage, type Coverage, type ProductAdMembership } from './coverage';

export type CoverageSnapshot =
  | { state: 'missing' | 'unavailable' | 'incomplete' | 'stale' }
  | { state: 'current'; syncedAt: string; memberships: ProductAdMembership[] };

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
  const { status, synced_at, expires_at, memberships } = value as Record<string, unknown>;
  if (status === 'incomplete') return { state: 'incomplete' };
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
