import type { ReactNode } from 'react';
import type { ProductAdMembership } from '@/lib/ads/coverage';
import type { LinkedProductAd } from '@/lib/ads/membership';

function hasEntityIds(row: ProductAdMembership): row is LinkedProductAd {
  return 'adId' in row && typeof row.adId === 'string' && row.adId.trim() !== '' &&
    'campaignId' in row && typeof row.campaignId === 'string' && row.campaignId.trim() !== '' &&
    'groupId' in row && typeof row.groupId === 'string' && row.groupId.trim() !== '';
}

function stateLabel(state: ProductAdMembership['adState']) {
  if (state === null) return 'Unknown';
  return state[0].toUpperCase() + state.slice(1);
}

export function groupProductMemberships(memberships: ProductAdMembership[]) {
  const idCounts = new Map<string, number>();
  for (const row of memberships) {
    if ('adId' in row && typeof row.adId === 'string') idCounts.set(row.adId, (idCounts.get(row.adId) ?? 0) + 1);
  }
  const bySku = new Map<string, { ads: LinkedProductAd[]; incomplete: boolean }>();
  for (const row of memberships) {
    if (row.sku === null) continue;
    const group = bySku.get(row.sku) ?? { ads: [], incomplete: false };
    if (hasEntityIds(row) && idCounts.get(row.adId) === 1) group.ads.push(row);
    else group.incomplete = true;
    bySku.set(row.sku, group);
  }
  return bySku;
}

export function ProductMembershipDetails({ evidence, children }: {
  evidence?: { ads: LinkedProductAd[]; incomplete: boolean };
  children?: ReactNode;
}) {
  if (!evidence) return null;

  return (
    <details className="mt-1 max-w-56 text-xs">
      <summary className="cursor-pointer underline">Product ad details</summary>
      {evidence.incomplete && (
        <p className="mt-2 text-muted">Some product ads have missing or ambiguous entity IDs.</p>
      )}
      <ul className="mt-2 space-y-2 break-all">
        {evidence.ads.map(ad => (
          <li key={ad.adId}>
            <p className="font-medium">Product ad {ad.adId} · {stateLabel(ad.adState)}</p>
            {ad.adGroupState === null && ad.campaignState === null && ad.targeting === null
              ? <p>Campaign and ad group linkage unavailable</p>
              : <>
                <p>Ad group {ad.groupId} · {stateLabel(ad.adGroupState)}</p>
                <p>Campaign {ad.campaignId} · {stateLabel(ad.campaignState)}</p>
                <p>{ad.targeting === 'automatic' ? 'Automatic targeting' :
                  ad.targeting === 'manual' ? 'Manual targeting' : 'Targeting unknown'}</p>
              </>}
          </li>
        ))}
      </ul>
      {children && <div className="mt-3">{children}</div>}
    </details>
  );
}
