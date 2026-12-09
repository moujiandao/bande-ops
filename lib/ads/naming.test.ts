import { describe, expect, it } from 'vitest';
import { draftName, validateDraftTemplate } from './naming';

describe('campaign naming', () => {
  it('renders repeated fields literally, including special characters in a SKU', () => {
    expect(draftName('{sku} / {targeting} / {sku}', 'AB$&{targeting}', 'manual')).toBe('AB$&{targeting} / manual / AB$&{targeting}');
  });
  it('requires supported fields and rejects misspellings', () => {
    expect(validateDraftTemplate('  {sku} - {targeting}  ')).toBe('{sku} - {targeting}');
    expect(() => validateDraftTemplate('{sku} {target}')).toThrow();
    expect(() => validateDraftTemplate('{sku}')).toThrow();
  });
});
