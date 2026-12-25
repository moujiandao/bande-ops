"use server";

import { revalidatePath } from 'next/cache';
import { boardAccess } from '@/lib/rnd/access';
import { validCardId, validateContent } from '@/lib/rnd/content';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireUser } from '@/lib/auth/guard';

export async function saveContent(cardId: string, expectedUpdate: string | null, input: unknown): Promise<{ version?: string; error?: string }> {
  const client = await boardAccess();
  if (typeof client === 'string') return { error: client };
  const actor = await requireUser();
  if (!validCardId(cardId) || (expectedUpdate !== null && !/^\d{4}-\d\d-\d\dT/.test(expectedUpdate))) return { error: 'Invalid card version. Reload.' };
  const { data: card, error: cardError } = await client.from('rnd_cards').select('id,google_doc_id').eq('id', cardId).maybeSingle();
  if (cardError || !card) return { error: 'Card is unavailable.' };
  if (card.google_doc_id) return { error: 'Unlink the Google Doc before editing the scratchpad.' };
  const { data: images, error: imageError } = await client.from('rnd_card_images').select('id').eq('card_id', cardId);
  if (imageError || !images) return { error: 'Could not verify card images.' };
  let content;
  try { content = validateContent(input, new Set(images.map(image => image.id))); }
  catch (error) { return { error: error instanceof Error ? error.message : 'Invalid document.' }; }
  const { data, error } = await createAdminClient().rpc('save_rnd_content', {
    p_actor: actor.id, p_card_id: cardId, p_expected_update: expectedUpdate, p_content_json: content.json,
    p_content_text: content.text,
  });
  if (error) return { error: error.code === 'P0002' ? 'This card changed in another session. Copy your draft, reload, and apply your changes again.' : 'Could not save the document.' };
  revalidatePath(`/rnd/${cardId}`);
  revalidatePath('/rnd');
  return { version: data as string };
}
