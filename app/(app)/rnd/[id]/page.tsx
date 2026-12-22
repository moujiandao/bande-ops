import { notFound } from 'next/navigation';
import Link from 'next/link';
import { boardAccess } from '@/lib/rnd/access';
import { createAdminClient } from '@/lib/supabase/admin';
import { validCardId } from '@/lib/rnd/content';
import { lanes, type Lane } from '@/lib/rnd/board';
import { Editor } from './editor';

const hints: Record<Lane, string[]> = {
  ideas: ['Target product / niche', 'Competitor references (links or screenshots)', 'Differentiation or improvement angle', 'Rough demand signal', 'Obvious risks or IP/compliance blockers'],
  supplier: ['Supplier name / contact', 'Unit cost + MOQ', 'Freight / landed cost estimate', 'Target retail price & rough ROI', 'Sample / quality feedback (notes or photos)'],
  production: ['PO / order quantity', 'Deposit / payment status', 'Estimated delivery date (EDD) + shipping method', 'Packaging / barcode / FNSKU readiness', 'Open production issues'],
  launched: ['Launch date', 'Final landed unit cost', 'Initial live notes / issues to watch', 'Next iteration ideas'],
};

export default async function CardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validCardId(id)) notFound();
  const client = await boardAccess();
  if (typeof client === 'string') return <p role="alert">{client}</p>;
  const { data: card, error } = await client.from('rnd_cards').select('id,title,swimlane,content_json,content_updated_at').eq('id', id).maybeSingle();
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
  return <div className="mx-auto max-w-4xl space-y-5">
    <Link href="/rnd" className="text-sm underline">← Product R&amp;D board</Link>
    <div><p className="text-sm text-muted">{lanes[lane]}</p><h1 className="text-2xl font-semibold">{card.title}</h1></div>
    <aside className="rounded-lg border border-border bg-panel-muted p-4 text-sm">
      <h2 className="font-semibold">Useful details for this stage</h2>
      <ul className="mt-2 list-disc pl-5">{hints[lane].map(hint => <li key={hint}>{hint}</li>)}</ul>
    </aside>
    <Editor cardId={id} initial={card.content_json ?? { type: 'doc', content: [{ type: 'paragraph', content: [] }] }} version={card.content_updated_at} previews={previews} />
  </div>;
}
