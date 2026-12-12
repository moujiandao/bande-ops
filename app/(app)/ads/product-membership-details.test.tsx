import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LinkedProductAd } from '@/lib/ads/membership';
import { groupProductMemberships, ProductMembershipDetails } from './product-membership-details';

const ad: LinkedProductAd = {
  sku: 'SKU-A',
  adId: 'ad-1',
  campaignId: 'campaign-1',
  groupId: 'group-1',
  adState: 'enabled',
  adGroupState: null,
  campaignState: 'paused',
  targeting: 'manual',
};

describe('product ad details', () => {
  it('shows each entity state separately, including a paused campaign and an unknown group state', () => {
    const evidence = groupProductMemberships([ad]).get('SKU-A');
    const markup = renderToStaticMarkup(<ProductMembershipDetails evidence={evidence} />);
    expect(markup).toContain('<summary');
    expect(markup).toMatch(/Product ad ad-1.*Enabled/);
    expect(markup).toMatch(/Ad group group-1.*Unknown/);
    expect(markup).toMatch(/Campaign campaign-1.*Paused/);
    expect(markup).toContain('Manual targeting');
  });

  it('reports missing or repeated IDs without displaying an ambiguous entity', () => {
    const complete = { ...ad, adId: 'ad-2' };
    const incomplete = { ...ad, adId: '', groupId: 'missing-group' };
    const groups = groupProductMemberships([ad, { ...ad, sku: 'SKU-B' }, complete, incomplete]);
    const markup = renderToStaticMarkup(<ProductMembershipDetails evidence={groups.get('SKU-A')} />);
    expect(markup).toContain('missing or ambiguous entity IDs');
    expect(markup).toContain('ad-2');
    expect(markup).not.toContain('ad-1');
    expect(markup).not.toContain('missing-group');
    expect(groups.get('SKU-B')).toEqual({ ads: [], incomplete: true });
    expect(renderToStaticMarkup(<ProductMembershipDetails evidence={groups.get('Other SKU')} />)).toBe('');
  });

  it('keeps asserted parent IDs out of the interface when linkage is unavailable', () => {
    const group = groupProductMemberships([{ ...ad, campaignState: null, targeting: null }]).get('SKU-A');
    const markup = renderToStaticMarkup(<ProductMembershipDetails evidence={group} />);
    expect(markup).toContain('Product ad ad-1');
    expect(markup).toContain('linkage unavailable');
    expect(markup).not.toContain('campaign-1');
    expect(markup).not.toContain('group-1');
  });

  it('keeps extra evidence inside the matching product details', () => {
    const groups = groupProductMemberships([ad]);
    const evidence = <button type="button">Check existing targets</button>;
    expect(renderToStaticMarkup(<ProductMembershipDetails evidence={groups.get('SKU-A')}>
      {evidence}
    </ProductMembershipDetails>)).toMatch(/<details.*<summary.*Check existing targets.*<\/details>/);
    expect(renderToStaticMarkup(<ProductMembershipDetails evidence={groups.get('SKU-B')}>
      {evidence}
    </ProductMembershipDetails>)).toBe('');
  });
});
