import { boardAccess } from '@/lib/rnd/access';
import { requireUser } from '@/lib/auth/guard';
import { validCardId } from '@/lib/rnd/content';
import { createAdminClient } from '@/lib/supabase/admin';

const bucket = 'rnd-card-images';
const maxBytes = 4 * 1024 * 1024;

function detectedMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 20 && [137,80,78,71,13,10,26,10].every((b,i) => bytes[i] === b) &&
    bytes.slice(-8).every((b,i) => b === [73,69,78,68,174,66,96,130][i])) return 'image/png';
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217) return 'image/jpeg';
  if (bytes.length >= 7 && /^GIF8[79]a$/.test(String.fromCharCode(...bytes.slice(0,6))) && bytes.at(-1) === 59) return 'image/gif';
  if (bytes.length >= 16 && String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8,12)) === 'WEBP' &&
    new DataView(bytes.buffer, bytes.byteOffset + 4, 4).getUint32(0, true) === bytes.length - 8) return 'image/webp';
  return null;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const client = await boardAccess();
  if (typeof client === 'string') return Response.json({ error: client }, { status: 403 });
  const actor = await requireUser();
  const { id: cardId } = await params;
  if (!validCardId(cardId)) return Response.json({ error: 'Invalid card.' }, { status: 400 });
  const origin = request.headers.get('origin');
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
  const protocol = request.headers.get('x-forwarded-proto') ?? url.protocol.slice(0, -1);
  if (origin !== protocol + '://' + host) return Response.json({ error: 'Invalid upload origin.' }, { status: 403 });
  const contentLength = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(contentLength) || contentLength <= 0) {
    return Response.json({ error: 'Upload size is required.' }, { status: 411 });
  }
  if (contentLength > maxBytes + 65536) return Response.json({ error: 'Choose an image up to 4 MiB.' }, { status: 413 });
  let file: FormDataEntryValue | null;
  try { file = (await request.formData()).get('file'); }
  catch { return Response.json({ error: 'Invalid upload.' }, { status: 400 }); }
  if (!(file instanceof File) || file.size < 1 || file.size > maxBytes) return Response.json({ error: 'Choose an image up to 4 MiB.' }, { status: 400 });
  const { data: card, error: cardError } = await client.from('rnd_cards').select('id,google_doc_id').eq('id', cardId).maybeSingle();
  if (cardError || !card) return Response.json({ error: 'Card is unavailable.' }, { status: 404 });
  if (card.google_doc_id) return Response.json({ error: 'Unlink the Google Doc before editing the scratchpad.' }, { status: 409 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length !== file.size || bytes.length > maxBytes) return Response.json({ error: 'Invalid image size.' }, { status: 400 });
  const mime = detectedMime(bytes);
  if (!mime || mime !== file.type) return Response.json({ error: 'Unsupported image bytes or file type.' }, { status: 400 });
  const id = crypto.randomUUID();
  const path = `${cardId}/${id}`;
  const admin = createAdminClient();
  const { error: uploadError } = await admin.storage.from(bucket).upload(path, bytes, { contentType: mime, upsert: false });
  if (uploadError) return Response.json({ error: 'Could not upload image.' }, { status: 500 });
  const { data: preview, error: previewError } = await admin.storage.from(bucket).createSignedUrl(path, 3600);
  if (previewError || !preview?.signedUrl) {
    await admin.storage.from(bucket).remove([path]);
    return Response.json({ error: 'Could not preview uploaded image.' }, { status: 500 });
  }
  const { error: recordError } = await admin.rpc('register_rnd_image', { p_actor: actor.id, p_card_id: cardId, p_image_id: id, p_mime_type: mime });
  if (recordError) {
    await admin.storage.from(bucket).remove([path]);
    return Response.json({ error: 'Could not attach image to card.' }, { status: 500 });
  }
  return Response.json({ id, url: preview.signedUrl });
}
