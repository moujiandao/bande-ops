import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from './route';

const { boardAccess, requireUser, createAdminClient, upload, signed, remove, rpc } = vi.hoisted(() => ({
  boardAccess: vi.fn(), requireUser: vi.fn(), createAdminClient: vi.fn(),
  upload: vi.fn(), signed: vi.fn(), remove: vi.fn(), rpc: vi.fn(),
}));
vi.mock('@/lib/rnd/access', () => ({ boardAccess }));
vi.mock('@/lib/auth/guard', () => ({ requireUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));

const cardId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function request(bytes: Uint8Array) {
  const form = new FormData();
  form.set('file', new File([bytes as BlobPart], 'sample.png', { type: 'image/png' }));
  return new Request(`https://example.test/rnd/${cardId}/upload`, { method: 'POST', body: form, headers: { origin: 'https://example.test', 'content-length': String(bytes.byteLength + 256) } });
}

beforeEach(() => {
  vi.resetAllMocks();
  boardAccess.mockResolvedValue({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: cardId }, error: null }) }) }) }) });
  requireUser.mockResolvedValue({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
  createAdminClient.mockReturnValue({ storage: { from: () => ({ upload, createSignedUrl: signed, remove }) }, rpc });
  upload.mockResolvedValue({ error: null });
  signed.mockResolvedValue({ data: { signedUrl: 'https://example.test/preview' }, error: null });
  remove.mockResolvedValue({ error: null });
  rpc.mockResolvedValue({ error: null });
});

it('rejects a PNG label on non-image bytes before storage write', async () => {
  const response = await POST(request(new TextEncoder().encode('not an image')), { params: Promise.resolve({ id: cardId }) });
  expect(response.status).toBe(400);
  expect(upload).not.toHaveBeenCalled();
});

it('removes uploaded bytes when metadata registration fails', async () => {
  rpc.mockResolvedValue({ error: { code: 'P0002' } });
  const bytes = new Uint8Array([...Array.from([137,80,78,71,13,10,26,10]), ...Array(8).fill(0), ...[73,69,78,68,174,66,96,130]]);
  const response = await POST(request(bytes), { params: Promise.resolve({ id: cardId }) });
  expect(response.status).toBe(500);
  expect(remove).toHaveBeenCalledWith([expect.stringContaining(cardId)]);
});

it('rejects an oversized upload before parsing the multipart body', async () => {
  const invalid = request(new Uint8Array(0));
  invalid.headers.set('content-length', String(5 * 1024 * 1024));
  const parse = vi.spyOn(invalid, 'formData');
  const response = await POST(invalid, { params: Promise.resolve({ id: cardId }) });
  expect(response.status).toBe(413);
  expect(parse).not.toHaveBeenCalled();
});

it('blocks image writes for a linked scratchpad before storage upload', async () => {
  boardAccess.mockResolvedValue({ from: () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: { id: cardId, google_doc_id: 'abcdefghijklmnopqrstuvwxyz123456' }, error: null }),
  }) }) }) });
  const bytes = new Uint8Array([...Array.from([137,80,78,71,13,10,26,10]), ...Array(8).fill(0), ...[73,69,78,68,174,66,96,130]]);
  expect((await POST(request(bytes), { params: Promise.resolve({ id: cardId }) })).status).toBe(409);
  expect(upload).not.toHaveBeenCalled();
});
