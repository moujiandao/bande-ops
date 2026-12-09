export const DEFAULT_DRAFT_TEMPLATE = '{sku} - {targeting}';

/** Templates use a small, explicit vocabulary so typos cannot silently leak into names. */
export function validateDraftTemplate(value: string): string {
  const template = value.trim();
  if (!template || template.length > 255) throw new Error('Template must be 1 to 255 characters.');
  const literals = template.replaceAll('{sku}', '').replaceAll('{targeting}', '');
  if (/[{}]/.test(literals)) throw new Error('Use only {sku} and {targeting} as template fields.');
  if (!template.includes('{sku}') || !template.includes('{targeting}')) {
    throw new Error('Template must include {sku} and {targeting}.');
  }
  return template;
}

export function draftName(template: string, sku: string, targeting: string): string {
  return template.replace(/\{sku\}|\{targeting\}/g, (token) => token === '{sku}' ? (sku || 'Product') : targeting);
}
