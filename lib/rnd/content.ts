export type RichNode = { type: string; attrs?: Record<string, unknown>; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: RichNode[] };
const imageRef = /^rnd-image:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/;
const allowed = new Set(['doc','paragraph','heading','bulletList','orderedList','listItem','text','hardBreak','table','tableRow','tableCell','tableHeader','image']);
const childrenOf: Record<string, Set<string>> = {
  doc: new Set(['paragraph','heading','bulletList','orderedList','table','image']),
  paragraph: new Set(['text','hardBreak']), heading: new Set(['text','hardBreak']),
  bulletList: new Set(['listItem']), orderedList: new Set(['listItem']),
  listItem: new Set(['paragraph','bulletList','orderedList','image']),
  table: new Set(['tableRow']), tableRow: new Set(['tableCell','tableHeader']),
  tableCell: new Set(['paragraph','heading','bulletList','orderedList','image']),
  tableHeader: new Set(['paragraph','heading','bulletList','orderedList','image']),
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function safeLink(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try { const url = new URL(value); return ['https:', 'http:', 'mailto:'].includes(url.protocol); }
  catch { return false; }
}

export function validateContent(input: unknown, cardImageIds: Set<string>): { json: RichNode; text: string } {
  if (JSON.stringify(input)?.length > 500000) throw new Error('Document is too large.');
  let count = 0;
  function walk(value: unknown, depth: number, parent?: string): { node: RichNode; text: string } {
    if (++count > 10000 || depth > 32 || !value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid document.');
    const raw = value as Record<string, unknown>;
    if (typeof raw.type !== 'string' || !allowed.has(raw.type)) throw new Error('Unsupported document content.');
    if (parent && !childrenOf[parent]?.has(raw.type)) throw new Error('Invalid document structure.');
    const keys = Object.keys(raw);
    if (keys.some(k => !['type','attrs','text','marks','content'].includes(k))) throw new Error('Unsupported document content.');
    const type = raw.type;
    const node: RichNode = { type };
    if (type === 'text') {
      if (typeof raw.text !== 'string' || raw.text.length > 200000 || raw.content || raw.attrs) throw new Error('Invalid text.');
      node.text = raw.text;
      if (raw.marks !== undefined) {
        if (!Array.isArray(raw.marks)) throw new Error('Invalid formatting.');
        node.marks = raw.marks.map((mark: unknown) => {
          if (!mark || typeof mark !== 'object' || Array.isArray(mark)) throw new Error('Invalid formatting.');
          const m = mark as Record<string, unknown>;
          if (m.type === 'bold' || m.type === 'italic') {
            if (Object.keys(m).some(k => k !== 'type')) throw new Error('Invalid formatting.');
            return { type: m.type };
          }
          if (m.type === 'link' && m.attrs && typeof m.attrs === 'object' && !Array.isArray(m.attrs)) {
            const attrs = m.attrs as Record<string, unknown>;
            if (Object.keys(m).some(k => !['type','attrs'].includes(k)) || Object.keys(attrs).some(k => !['href','target','rel','class','title'].includes(k)) || !safeLink(attrs.href)) throw new Error('Invalid link.');
            return { type: 'link', attrs: { href: attrs.href } };
          }
          throw new Error('Unsupported formatting.');
        });
      }
      return { node, text: node.text + (node.marks?.find(m => m.type === 'link')?.attrs?.href ? ` (${node.marks.find(m => m.type === 'link')!.attrs!.href})` : '') };
    }
    if (raw.text !== undefined || raw.marks !== undefined) throw new Error('Invalid document.');
    if (type === 'image') {
      const attrs = raw.attrs;
      if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs) || raw.content) throw new Error('Invalid image.');
      const src = (attrs as Record<string, unknown>).src;
      const match = typeof src === 'string' && imageRef.exec(src);
      if (!match || !cardImageIds.has(match[1]) || Object.keys(attrs).some(k => !['src','alt','title','width','height'].includes(k))) throw new Error('Image does not belong to this card.');
      const alt = (attrs as Record<string, unknown>).alt;
      if (alt != null && (typeof alt !== 'string' || alt.length > 500)) throw new Error('Invalid image description.');
      node.attrs = { src, ...(alt ? { alt } : {}) };
      return { node, text: alt ? `[Image: ${alt}]` : '[Image]' };
    }
    if (type === 'heading') {
      const level = (raw.attrs as Record<string, unknown> | undefined)?.level;
      if (![1,2,3].includes(level as number) || Object.keys(raw.attrs as object).some(k => k !== 'level')) throw new Error('Invalid heading.');
      node.attrs = { level };
    } else if (type === 'tableCell' || type === 'tableHeader') {
      const attrs = raw.attrs as Record<string, unknown> | undefined;
      if (attrs && (Object.keys(attrs).some(k => !['colspan','rowspan','colwidth','align'].includes(k)) ||
        ![attrs.colspan ?? 1, attrs.rowspan ?? 1].every(n => Number.isInteger(n) && Number(n) >= 1 && Number(n) <= 20) ||
        (attrs.colwidth != null && (!Array.isArray(attrs.colwidth) || attrs.colwidth.some(n => !Number.isInteger(n) || n < 1 || n > 2000))))) throw new Error('Invalid table cell.');
      if (attrs) {
        const { colspan = 1, rowspan = 1, colwidth, align } = attrs;
        if (align != null && (typeof align !== 'string' || !['left','center','right'].includes(align))) throw new Error('Invalid cell alignment.');
        node.attrs = { colspan, rowspan, ...(colwidth ? { colwidth } : {}), ...(align ? { align } : {}) };
      }
    } else if (raw.attrs !== undefined) {
      if (type === 'orderedList' && raw.attrs && typeof raw.attrs === 'object' && !Array.isArray(raw.attrs) && Object.keys(raw.attrs).every(k => k === 'start' || k === 'type') && Number.isInteger((raw.attrs as Record<string, unknown>).start)) node.attrs = { start: (raw.attrs as Record<string, unknown>).start };
      else if (type === 'table' && raw.attrs && typeof raw.attrs === 'object' && !Array.isArray(raw.attrs) && Object.keys(raw.attrs).every(k => k === 'class')) { /* discard presentation class */ }
      else throw new Error('Unsupported document attributes.');
    }
    if (type === 'hardBreak') {
      if (raw.content) throw new Error('Invalid line break.');
      return { node, text: '\n' };
    }
    const rawChildren = raw.content ?? (type === 'paragraph' || type === 'heading' ? [] : null);
    if (!Array.isArray(rawChildren)) throw new Error('Invalid document structure.');
    const children = rawChildren.map(child => walk(child, depth + 1, type));
    node.content = children.map(child => child.node);
    const separator = type === 'tableRow' ? '\t' : ['doc','table','bulletList','orderedList','listItem'].includes(type) ? '\n' : '';
    return { node, text: children.map(child => type === 'tableRow' ? child.text.trimEnd() : child.text).join(separator) + (['paragraph','heading'].includes(type) ? '\n' : '') };
  }
  const result = walk(input, 0);
  if (result.node.type !== 'doc' || result.text.length > 200000) throw new Error('Invalid document.');
  return { json: result.node, text: result.text.trim() };
}

export function validCardId(id: string): boolean { return uuid.test(id); }
