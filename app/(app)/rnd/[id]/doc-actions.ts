'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/guard';
import { boardAccess } from '@/lib/rnd/access';
import { validCardId } from '@/lib/rnd/content';
import { parseGoogleDocUrl } from '@/lib/rnd/google-doc';
import { createAdminClient } from '@/lib/supabase/admin';

export async function changeDoc(cardId: string, expectedUpdate: string, input: string | null): Promise<{ error?: string }> {
  const client = await boardAccess();
  if (typeof client === 'string') return { error: client };
  if (!validCardId(cardId) || typeof expectedUpdate !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(expectedUpdate)) return { error: 'Invalid card version. Reload.' };
  const doc = input === null ? null : typeof input === 'string' ? parseGoogleDocUrl(input.trim()) : null;
  if (input !== null && !doc) return { error: 'Enter a Google Docs document link.' };
  const { data: card, error } = await client.from('rnd_cards').select('id,updated_at,google_doc_id').eq('id', cardId).maybeSingle();
  if (error || !card) return { error: 'Card is unavailable.' };
  if (card.updated_at !== expectedUpdate) return { error: 'The card changed. Reload and try again.' };
  if (card.google_doc_id === doc?.id || (!card.google_doc_id && !doc)) return {};
  const actor = await requireUser();
  const result = await createAdminClient().rpc('change_rnd_doc', {
    p_actor: actor.id, p_card_id: cardId, p_expected_update: expectedUpdate, p_doc_id: doc?.id ?? null,
  });
  if (result.error) return { error: result.error.code === 'P0002'
    ? 'The card changed. Reload and try again.' : 'Could not change the document link.' };
  revalidatePath(`/rnd/${cardId}`);
  revalidatePath('/rnd');
  return {};
}
