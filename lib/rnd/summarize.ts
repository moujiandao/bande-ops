import 'server-only';
import { revalidatePath } from 'next/cache';
import { boardAccess } from './access';
import { validCardId, validateContent, type RichNode } from './content';
import { validLane, parseSummary, type CardSummary } from './summary';
import { requestSummary, summaryModel, type SummaryModel, type SummaryImage } from './summary-model';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireUser } from '@/lib/auth/guard';

const maxImages = 4;
const maxImageBytes = 4 * 1024 * 1024;
const maxTotalBytes = 8 * 1024 * 1024;
const maxText = 20000;
const mimeTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

function referencedImages(doc: RichNode): string[] {
  const ids: string[] = [];
  function visit(node: RichNode) {
    if (node.type === 'image') ids.push(String(node.attrs?.src).slice(10));
    node.content?.forEach(visit);
  }
  visit(doc);
  return [...new Set(ids)];
}

export async function summarizeSavedCard(cardId: string, model: SummaryModel = requestSummary): Promise<{ summary?: CardSummary; error?: string }> {
  const client = await boardAccess();
  if (typeof client === 'string') return { error: client };
  if (!validCardId(cardId)) return { error: 'Invalid card.' };
  const actor = await requireUser();
  const { data: card, error: cardError } = await client.from('rnd_cards')
    .select('id,title,swimlane,updated_at,content_json,content_updated_at,google_doc_id,source_generation').eq('id', cardId).maybeSingle();
  if (cardError || !card || !validLane(card.swimlane)) return { error: 'Card is unavailable.' };
  if (card.google_doc_id) return { error: 'Linked Google Docs are not available for summarizing yet. Previous summaries are unchanged.' };
  if (!card.content_json || !card.content_updated_at) return { error: 'Save the document before summarizing.' };
  const { data: rows, error: imageError } = await client.from('rnd_card_images')
    .select('id,storage_path,mime_type').eq('card_id', cardId);
  if (imageError || !rows) return { error: 'Could not verify card images.' };
  const imageRows = new Map(rows.map(row => [row.id, row]));
  let doc: ReturnType<typeof validateContent>;
  try { doc = validateContent(card.content_json, new Set(imageRows.keys())); }
  catch { return { error: 'Saved document is invalid. Edit and save it again.' }; }
  const ids = referencedImages(doc.json);
  if (ids.length > maxImages) return { error: `This card has too many saved images. Summaries support up to ${maxImages}.` };
  if (doc.text.length > maxText) return { error: 'Saved text is too long to summarize. Shorten the document and save it.' };
  if (!doc.text && !ids.length) return { error: 'Add and save card details before summarizing.' };
  if (!process.env.DEEPSEEK_API_KEY && model === requestSummary) return { error: 'Summary service is unavailable.' };

  const admin = createAdminClient();
  const { data: requestOrder, error: beginError } = await admin.rpc('begin_rnd_summary', {
    p_actor: actor.id, p_card_id: cardId, p_lane: card.swimlane,
    p_source_updated_at: card.content_updated_at, p_card_updated_at: card.updated_at,
    p_source_generation: card.source_generation,
  });
  if (beginError || typeof requestOrder !== 'number') return { error: 'The card changed. Reload and try again.' };
  const images: SummaryImage[] = [];
  let totalBytes = 0;
  for (const id of ids) {
    const row = imageRows.get(id);
    if (!row || !mimeTypes.has(row.mime_type)) return { error: 'A saved image has an unsupported type.' };
    const { data: blob, error } = await admin.storage.from('rnd-card-images').download(row.storage_path);
    if (error || !blob) return { error: 'Could not read a saved image. Try again.' };
    if (!blob.size || blob.size > maxImageBytes || totalBytes + blob.size > maxTotalBytes) {
      return { error: 'Saved images exceed the 4 MiB per image or 8 MiB total summary limit.' };
    }
    const bytes = Buffer.from(await blob.arrayBuffer());
    totalBytes += bytes.length;
    if (!bytes.length || bytes.length > maxImageBytes || totalBytes > maxTotalBytes) return { error: 'Saved images exceed the 4 MiB per image or 8 MiB total summary limit.' };
    images.push({ mime: row.mime_type, base64: bytes.toString('base64') });
  }

  let parsed: ReturnType<typeof parseSummary>;
  try { parsed = parseSummary(await model({ lane: card.swimlane, title: card.title, text: doc.text, images }), card.swimlane); }
  catch (error) {
    const message = error instanceof Error ? error.message : '';
    const known = new Set([
      'Summary service is unavailable.', 'Summary service failed. Try again.',
      'Summary service returned no output.', 'Summary service returned incomplete output.',
      'Summary service returned malformed output.', 'Summary service output was too large.',
    ]);
    return { error: `${known.has(message) ? message : message === 'Malformed summary.'
      ? 'Summary service returned malformed output.' : 'Summary service could not complete the request.'} Previous summaries are unchanged.` };
  }
  const { data, error } = await admin.rpc('save_rnd_summary', {
    p_actor: actor.id, p_card_id: cardId, p_lane: card.swimlane,
    p_source_updated_at: card.content_updated_at, p_card_updated_at: card.updated_at,
    p_source_generation: card.source_generation,
    p_request_order: requestOrder,
    p_short_summary: parsed.short_summary, p_summary_markdown: parsed.summary_markdown,
    p_checklist_json: parsed.checklist_json, p_model: summaryModel,
  });
  if (error || !data) return { error: error?.code === 'P0002'
    ? 'The card or summary changed while this was running. Reload and try again.'
    : 'Could not save the summary. Previous summaries are unchanged.' };
  revalidatePath('/rnd');
  revalidatePath(`/rnd/${cardId}`);
  return { summary: data as CardSummary };
}
