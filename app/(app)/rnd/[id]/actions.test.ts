import { beforeEach, expect, it, vi } from 'vitest';
import { saveContent } from './actions';

const { boardAccess, requireUser, createAdminClient, rpc, revalidatePath } = vi.hoisted(() => ({
  boardAccess: vi.fn(), requireUser: vi.fn(), createAdminClient: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock('@/lib/rnd/access', () => ({ boardAccess }));
vi.mock('@/lib/auth/guard', () => ({ requireUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));
vi.mock('next/cache', () => ({ revalidatePath }));

const cardId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const imageId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const version = '2026-12-21T00:00:00.123456+00:00';
const content = { type: 'doc', content: [{ type: 'image', attrs: { src: `rnd-image:${imageId}` } }] };

beforeEach(() => {
  vi.resetAllMocks();
  requireUser.mockResolvedValue({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' });
  const client = { from: vi.fn((table: string) => ({
    select: () => ({ eq: () => table === 'rnd_cards'
      ? { maybeSingle: async () => ({ data: { id: cardId }, error: null }) }
      : Promise.resolve({ data: [{ id: imageId }], error: null }) }),
  })) };
  boardAccess.mockResolvedValue(client);
  createAdminClient.mockReturnValue({ rpc });
  rpc.mockResolvedValue({ data: '2026-12-21T00:00:01.000001+00:00', error: null });
});

it('saves canonical image references with the content version and actor', async () => {
  expect(await saveContent(cardId, version, content)).toEqual({ version: '2026-12-21T00:00:01.000001+00:00' });
  expect(rpc).toHaveBeenCalledWith('save_rnd_content', expect.objectContaining({
    p_card_id: cardId, p_expected_update: version,
    p_actor: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', p_content_json: content,
  }));
  expect(revalidatePath).toHaveBeenCalledWith(`/rnd/${cardId}`);
  expect(revalidatePath).toHaveBeenCalledWith('/rnd');
});

it('reports a shared editing conflict without claiming a save', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: 'P0002' } });
  expect((await saveContent(cardId, version, content)).error).toMatch(/changed in another session/);
  expect(revalidatePath).not.toHaveBeenCalled();
});

it('rejects a foreign image before the write RPC', async () => {
  const invalid = { type: 'doc', content: [{ type: 'image', attrs: { src: 'rnd-image:dddddddd-dddd-4ddd-8ddd-dddddddddddd' } }] };
  expect((await saveContent(cardId, version, invalid)).error).toMatch(/does not belong/);
  expect(rpc).not.toHaveBeenCalled();
});

it('blocks a linked scratchpad before the content RPC', async () => {
  boardAccess.mockResolvedValue({ from: () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: { id: cardId, google_doc_id: 'abcdefghijklmnopqrstuvwxyz123456' }, error: null }),
  }) }) }) });
  expect((await saveContent(cardId, version, content)).error).toMatch(/Unlink/);
  expect(rpc).not.toHaveBeenCalled();
});
