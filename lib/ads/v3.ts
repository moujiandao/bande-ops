import type { Campaign, CampaignState, CampaignTargetingType } from './types';

/**
 * Pure, I/O-free mappers from the Sponsored Products **v3** API wire shape to
 * our normalized {@link Campaign}. Keeping these pure makes the v3 contract
 * table-testable without touching the network (see `v3.test.ts`).
 *
 * Two things differ from the deprecated v2 shape these mappers replace:
 *   1. `state` is UPPERCASE on the wire ('ENABLED' | 'PAUSED' | 'ARCHIVED').
 *   2. The daily budget is a NESTED object (`budget: { budget, budgetType }`),
 *      not a top-level `dailyBudget`.
 *
 * UNKNOWN-budget invariant: an absent/non-numeric budget maps to `null`
 * (UNKNOWN), NEVER 0 — null means "Amazon gave us no number" and must never be
 * folded into spend math as zero.
 */

/**
 * Map a v3 campaign state to our normalized lowercase {@link CampaignState}.
 * Case-insensitive. Unknown/missing values map to 'paused' — the safe,
 * non-spending default — rather than guessing 'enabled'.
 */
export function parseV3State(raw: string): CampaignState {
  switch (typeof raw === 'string' ? raw.toLowerCase() : '') {
    case 'enabled':
      return 'enabled';
    case 'archived':
      return 'archived';
    case 'paused':
      return 'paused';
    default:
      return 'paused';
  }
}

/** The nested v3 budget object (partial; only the field we map). */
interface V3Budget {
  budget?: unknown;
  budgetType?: unknown;
}

/**
 * Extract the **daily** budget number from the nested v3 budget object.
 * Non-numeric/absent (including NaN/Infinity) maps to `null` (UNKNOWN), NEVER 0.
 * Only DAILY budgets map to our `dailyBudget`; a non-daily type (e.g. LIFETIME)
 * maps to `null` so its amount is never mis-reported as a daily figure. An
 * absent budgetType is treated as DAILY (the SP default).
 */
export function parseV3Budget(budgetObj: unknown): number | null {
  if (budgetObj == null || typeof budgetObj !== 'object') return null;
  const { budget: raw, budgetType } = budgetObj as V3Budget;
  if (typeof budgetType === 'string' && budgetType.toLowerCase() !== 'daily') {
    return null;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return null;
}

/**
 * Map a v3 `targetingType` ('AUTO' | 'MANUAL') to our normalized lowercase
 * {@link CampaignTargetingType}. Unknown/missing values map to `null` (UNKNOWN),
 * never guessed.
 */
export function parseV3TargetingType(raw: unknown): CampaignTargetingType | null {
  if (typeof raw !== 'string') return null;
  switch (raw.trim().toLowerCase()) {
    case 'auto':
    case 'automatic':
      return 'automatic';
    case 'manual':
      return 'manual';
    default:
      return null;
  }
}

/**
 * Parse a v3 calendar date ('YYYY-MM-DD', or legacy 'YYYYMMDD') to canonical
 * 'YYYY-MM-DD'. Rejects invalid calendar dates (e.g. '2026-02-30') and
 * non-string/empty inputs as `null`.
 */
export function parseV3Date(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const compactMatch = isoMatch ? null : /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  const match = isoMatch ?? compactMatch;
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

/** A raw v3 campaign (partial; only the fields we map). */
interface V3Campaign {
  campaignId?: number | string;
  name?: string;
  state?: string;
  budget?: unknown;
  targetingType?: unknown;
  startDate?: unknown;
  endDate?: unknown;
}

/**
 * Combine the field mappers into a normalized {@link Campaign}. Accepts
 * `unknown` because it parses untrusted wire data: campaignId is stringified;
 * name defaults to ''; state, budget, targetingType, and dates follow the rules
 * above.
 */
export function parseV3Campaign(raw: unknown): Campaign {
  const c = (raw != null && typeof raw === 'object' ? raw : {}) as V3Campaign;
  return {
    campaignId: c.campaignId != null ? String(c.campaignId) : '',
    name: c.name ?? '',
    state: parseV3State(c.state as string),
    dailyBudget: parseV3Budget(c.budget),
    targetingType: parseV3TargetingType(c.targetingType),
    startDate: parseV3Date(c.startDate),
    endDate: parseV3Date(c.endDate),
  };
}
