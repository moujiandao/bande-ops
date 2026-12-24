import { beforeEach, expect, it, vi } from 'vitest';
import { summarizeSavedCard } from './summarize';
import { summaryRubric } from './summary';

vi.mock('server-only', () => ({}));

const { boardAccess, requireUser, createAdminClient, rpc, download, revalidatePath } = vi.hoisted(() => ({
  boardAccess: vi.fn(), requireUser: vi.fn(), createAdminClient: vi.fn(), rpc: vi.fn(), download: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock('./access', () => ({ boardAccess }));
vi.mock('@/lib/auth/guard', () => ({ requireUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('./summary-model', () => ({ summaryModel: 'deepseek-flash', requestSummary: vi.fn() }));

const cardId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const imageId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const version = '2026-12-21T00:00:00Z';
const card = { id: cardId, title: 'Widget', swimlane: 'ideas', updated_at: version, content_updated_at: version,
  content_json: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A saved note' }] },
    { type: 'image', attrs: { src: `rnd-image:${imageId}` } }] } };
const image = { id: imageId, storage_path: `${cardId}/${imageId}`, mime_type: 'image/png' };
const result = { short_summary: 'Widget brief', summary_markdown: 'Saved evidence',
  checklist: summaryRubric.ideas.map(({ key }) => ({ key, status: 'missing', detail: 'Not in saved note' })) };

beforeEach(() => {
  vi.resetAllMocks();
  requireUser.mockResolvedValue({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' });
  boardAccess.mockResolvedValue({ from: (name: string) => ({ select: () => ({ eq: () =>
    name === 'rnd_cards' ? { maybeSingle: async () => ({ data: card, error: null }) }
      : Promise.resolve({ data: [image], error: null }) }) }) });
  download.mockResolvedValue({ data: new Blob([new Uint8Array([1, 2, 3])]), error: null });
  rpc.mockImplementation(async (name: string) => name === 'begin_rnd_summary'
    ? { data: 7, error: null }
    : { data: { ...result, checklist_json: result.checklist, model: 'deepseek-flash', source_updated_at: version, generated_at: version }, error: null });
  createAdminClient.mockReturnValue({ rpc, storage: { from: () => ({ download }) } });
});

it('uses only the saved document and card-owned referenced image', async () => {
  const model = vi.fn().mockResolvedValue(result);
  expect((await summarizeSavedCard(cardId, model)).summary?.short_summary).toBe('Widget brief');
  expect(model).toHaveBeenCalledWith(expect.objectContaining({ lane: 'ideas', text: 'A saved note\n\n[Image]', images: [{ mime: 'image/png', base64: 'AQID' }] }));
  expect(download).toHaveBeenCalledWith(image.storage_path);
  expect(rpc).toHaveBeenCalledWith('save_rnd_summary', expect.objectContaining({ p_lane: 'ideas', p_request_order: 7, p_source_updated_at: version }));
  expect(revalidatePath).toHaveBeenCalledWith('/rnd');
});

it('denies access before reading or calling the model', async () => {
  boardAccess.mockResolvedValue('Product R&D requires an owner or staff profile.');
  const model = vi.fn();
  expect((await summarizeSavedCard(cardId, model)).error).toMatch(/owner or staff/);
  expect(model).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it('rejects foreign images without reading storage or writing a summary', async () => {
  boardAccess.mockResolvedValue({ from: (name: string) => ({ select: () => ({ eq: () =>
    name === 'rnd_cards' ? { maybeSingle: async () => ({ data: card, error: null }) }
      : Promise.resolve({ data: [], error: null }) }) }) });
  expect((await summarizeSavedCard(cardId, vi.fn())).error).toMatch(/invalid/);
  expect(download).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it('preserves successful summaries on malformed output or a stale write', async () => {
  const malformed = vi.fn().mockResolvedValue({ ...result, checklist: [] });
  expect((await summarizeSavedCard(cardId, malformed)).error).toMatch(/Previous summaries are unchanged/);
  expect(rpc).not.toHaveBeenCalledWith('save_rnd_summary', expect.anything());
  rpc.mockImplementation(async (name: string) => name === 'begin_rnd_summary'
    ? { data: 7, error: null } : { data: null, error: { code: 'P0002' } });
  expect((await summarizeSavedCard(cardId, vi.fn().mockResolvedValue(result))).error).toMatch(/changed/);
  expect(revalidatePath).not.toHaveBeenCalled();
});

it('never sends a linked card scratchpad to the model', async () => {
  boardAccess.mockResolvedValue({ from: () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: { ...card, google_doc_id: 'abcdefghijklmnopqrstuvwxyz123456' }, error: null }),
  }) }) }) });
  const model = vi.fn();
  expect((await summarizeSavedCard(cardId, model)).error).toMatch(/Linked Google Docs/);
  expect(model).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});
