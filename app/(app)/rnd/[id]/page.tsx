import { notFound } from 'next/navigation';
import Link from 'next/link';
import { boardAccess } from '@/lib/rnd/access';
import { createAdminClient } from '@/lib/supabase/admin';
import { validCardId } from '@/lib/rnd/content';
import { lanes, type Lane } from '@/lib/rnd/board';
import { Editor } from './editor';
import { summaryRubric, type CardSummary } from '@/lib/rnd/summary';

export default async function CardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validCardId(id)) notFound();
  const client = await boardAccess();
  if (typeof client === 'string') return <p role="alert">{client}</p>;
  const { data: card, error } = await client.from('rnd_cards').select('id,title,swimlane,content_json,content_updated_at,updated_at,google_doc_id,source_generation').eq('id', id).maybeSingle();
  if (error || !card) notFound();
  const { data: images, error: imageError } = await client.from('rnd_card_images').select('id,storage_path').eq('card_id', id);
  if (imageError || !images) return <p role="alert">Could not load card images. Reload to try again.</p>;
  const admin = createAdminClient();
  const previews: Record<string,string> = {};
  for (const image of images) {
    const { data } = await admin.storage.from('rnd-card-images').createSignedUrl(image.storage_path, 3600);
    if (data?.signedUrl) previews[image.id] = data.signedUrl;
  }
  const lane = card.swimlane as Lane;
  const { data: summary, error: summaryError } = await client.from('rnd_card_summaries')
    .select('short_summary,summary_markdown,checklist_json,model,source_updated_at,generated_at')
    .eq('card_id', id).eq('swimlane', lane).eq('source_generation', card.source_generation).maybeSingle();
  if (summaryError) return <p role="alert">Could not load the card summary. Reload to try again.</p>;
  return <div className="mx-auto max-w-4xl space-y-5">
    <Link href="/rnd" className="text-sm underline">← Product R&amp;D board</Link>
    <div><p className="text-sm text-muted">{lanes[lane]}</p><h1 className="text-2xl font-semibold">{card.title}</h1></div>
    <aside className="rounded-lg border border-border bg-panel-muted p-4 text-sm">
      <h2 className="font-semibold">Useful details for this stage</h2>
      <ul className="mt-2 list-disc pl-5">{summaryRubric[lane].map(hint => <li key={hint.key}>{hint.label}</li>)}</ul>
    </aside>
    <Editor cardId={id} lane={lane} summary={summary as CardSummary | null} initial={card.content_json ?? { type: 'doc', content: [{ type: 'paragraph', content: [] }] }} version={card.content_updated_at} previews={previews} docId={card.google_doc_id} cardVersion={card.updated_at} />
  </div>;
}
