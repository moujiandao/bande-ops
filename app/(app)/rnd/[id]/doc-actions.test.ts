import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changeDoc } from './doc-actions';

vi.mock('server-only', () => ({}));
const { boardAccess, requireUser, createAdminClient, rpc, revalidatePath } = vi.hoisted(() => ({
  boardAccess: vi.fn(), requireUser: vi.fn(), createAdminClient: vi.fn(),
  rpc: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock('@/lib/rnd/access', () => ({ boardAccess }));
vi.mock('@/lib/auth/guard', () => ({ requireUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));
vi.mock('next/cache', () => ({ revalidatePath }));

const cardId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', version = '2026-12-21T00:00:00Z';
const id = 'abcdefghijklmnopqrstuvwxyz123456', url = `https://docs.google.com/document/d/${id}/edit`;
let card: { id: string; updated_at: string; google_doc_id: string | null };
let fetcher: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetAllMocks();
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  card = { id: cardId, updated_at: version, google_doc_id: null };
  boardAccess.mockResolvedValue({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: card, error: null }) }) }) }) });
  requireUser.mockResolvedValue({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' });
  createAdminClient.mockReturnValue({ rpc });
  rpc.mockResolvedValue({ data: version, error: null });
});

afterEach(() => { vi.unstubAllGlobals(); });

it('attaches, replaces, unlinks, and handles conflicts without calling Google', async () => {
  expect(await changeDoc(cardId, version, url)).toEqual({});
  expect(fetcher).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledWith('change_rnd_doc', expect.objectContaining({ p_doc_id: id, p_expected_update: version }));
  expect(revalidatePath).toHaveBeenCalledWith('/rnd');
  card.google_doc_id = 'previousDocumentId1234567890';
  expect(await changeDoc(cardId, version, url)).toEqual({});
  card.google_doc_id = id;
  expect(await changeDoc(cardId, version, null)).toEqual({});
  expect(rpc).toHaveBeenCalledWith('change_rnd_doc', expect.objectContaining({ p_doc_id: null }));
  rpc.mockResolvedValue({ data: null, error: { code: 'P0002' } });
  expect((await changeDoc(cardId, version, null)).error).toMatch(/changed/);
  expect(fetcher).not.toHaveBeenCalled();
});

it('keeps the source intact on invalid URL, same link, stale version, or denied role', async () => {
  expect((await changeDoc(cardId, version, 'https://example.test')).error).toMatch(/Google Docs/);
  card.google_doc_id = id;
  expect(await changeDoc(cardId, version, url)).toEqual({});
  card.updated_at = '2026-12-21T00:00:01Z';
  expect((await changeDoc(cardId, version, url)).error).toMatch(/changed/);
  boardAccess.mockResolvedValue('Product R&D requires an owner or staff profile.');
  expect((await changeDoc(cardId, version, url)).error).toMatch(/owner or staff/);
  expect(rpc).not.toHaveBeenCalled(); expect(revalidatePath).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
