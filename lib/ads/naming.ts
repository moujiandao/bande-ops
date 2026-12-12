export const DEFAULT_DRAFT_TEMPLATE = '{sku} - {targeting}';
export const MAX_DRAFT_DESCRIPTOR_LENGTH = 60;
const draftTokens = /\{(sku|targeting|descriptor)\}/g;

/** Templates use a small, explicit vocabulary so typos cannot silently leak into names. */
export function validateDraftTemplate(value: string): string {
  const template = value.trim();
  if (!template || template.length > 255) throw new Error('Template must be 1 to 255 characters.');
  const literals = template.replace(draftTokens, '');
  if (/[{}]/.test(literals)) throw new Error('Use only {sku}, {targeting} and {descriptor} as template fields.');
  if (!template.includes('{sku}') || !template.includes('{targeting}')) {
    throw new Error('Template must include {sku} and {targeting}.');
  }
  return template;
}

export function draftName(template: string, sku: string, targeting: string, descriptor = ''): string {
  const values = { sku: sku || 'Product', targeting, descriptor: descriptor.trim() };
  return template.replace(draftTokens, (_match, token: keyof typeof values) => values[token]);
}

export function needsDraftDescriptor(campaign: string | null, group: string | null): boolean {
  return Boolean(campaign?.includes('{descriptor}') || group?.includes('{descriptor}'));
}
