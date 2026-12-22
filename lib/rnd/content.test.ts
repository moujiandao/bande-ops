import { expect, it } from 'vitest';
import { validateContent, type RichNode } from './content';

const image = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const doc = { type: 'doc', content: [
  { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Costs' }] },
  { type: 'table', content: [{ type: 'tableRow', content: [
    { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Supplier' }] }] },
    { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '$4', marks: [{ type: 'link', attrs: { href: 'https://example.com/quote', title: null } }] }] }] },
  ] }] },
  { type: 'image', attrs: { src: `rnd-image:${image}`, alt: 'Sample' } },
] };

it('indexes headings, table cells, link targets and image descriptions', () => {
  const result = validateContent(doc, new Set([image]));
  expect(result.text).toContain('Supplier\t$4 (https://example.com/quote)');
  expect(result.text).toContain('[Image: Sample]');
  expect(JSON.stringify(result.json)).not.toContain('signedUrl');
});

it.each([
  'https://example.com/image.png', 'data:image/png;base64,AAAA',
  'rnd-image:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
])('rejects invalid or foreign image source %s', src => {
  const invalid = structuredClone(doc) as RichNode;
  invalid.content![2].attrs!.src = src;
  expect(() => validateContent(invalid, new Set([image]))).toThrow();
});

it('rejects rich text execution and strips link presentation attributes', () => {
  const invalid = structuredClone(doc) as RichNode;
  invalid.content![1].content![0].content![1].content![0].content![0].marks![0].attrs!.href = 'javascript:alert(1)';
  expect(() => validateContent(invalid, new Set([image]))).toThrow();
  const cleaned = validateContent(doc, new Set([image]));
  expect(cleaned.json.content?.[1].content?.[0].content?.[1].content?.[0].content?.[0].marks?.[0].attrs).toEqual({ href: 'https://example.com/quote' });
});

it('accepts the attributes and empty blocks emitted by the configured editor', () => {
  const liveShape = { type: 'doc', content: [
    { type: 'orderedList', attrs: { start: 1, type: null }, content: [
      { type: 'listItem', content: [{ type: 'paragraph' }] },
    ] },
    { type: 'table', content: [{ type: 'tableRow', content: [
      { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
        content: [{ type: 'paragraph' }] },
    ] }] },
    { type: 'image', attrs: { src: 'rnd-image:' + image, title: null, width: null, height: null } },
    { type: 'paragraph' },
  ] };
  const { json, text } = validateContent(liveShape, new Set([image]));
  expect(text).toBe('[Image]');
  expect(json.content?.[2].attrs).toEqual({ src: 'rnd-image:' + image });
});
