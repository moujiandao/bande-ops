import { describe, expect, it } from 'vitest';
import { preserveReportNumber, reportIdentifier, reportMoneyCents } from './advertised-product-rows';

function amount(json: string): number | null {
  return reportMoneyCents(JSON.parse(json, (_key: string, value: unknown, context?: { source: string }) =>
    preserveReportNumber('cost', value, context)));
}

describe('report money conversion', () => {
  // Primitive math checks; report rows still require captured Amazon evidence.
  it('preserves zero and sums using exact whole cents', () => {
    expect(amount('0')).toBe(0);
    expect(amount('1.29')).toBe(129);
    expect(amount('90071992547409.91')).toBe(9007199254740991);
  });

  it.each(['null', '"0"', '-1', '0.001', '0.10000000000000001', '1e400', '100000000000000'])('keeps unsupported or missing amounts unknown (%s)', value => {
    expect(amount(value)).toBeNull();
  });
});

describe('report identity conversion', () => {
  it.each(['adId', 'adGroupId', 'campaignId'])('preserves the exact %s number token', column => {
    const parsed = JSON.parse('9007199254740993', (_key: string, value: unknown, context?: { source: string }) =>
      preserveReportNumber(column, value, context));
    expect(reportIdentifier(parsed)).toBe('9007199254740993');
    expect(reportIdentifier(9007199254740992)).toBeNull();
    expect(reportIdentifier('1e3')).toBeNull();
  });
});
