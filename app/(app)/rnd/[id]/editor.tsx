"use client";

import { useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import type { JSONContent } from '@tiptap/react';
import { saveContent } from './actions';
import { changeDoc } from './doc-actions';
import styles from './editor.module.css';
import type { Lane } from '@/lib/rnd/board';
import type { CardSummary } from '@/lib/rnd/summary';
import { SummaryPanel } from './summary-panel';

function replaceImages(value: JSONContent, transform: (src: string) => string): JSONContent {
  return {
    ...value,
    ...(value.type === 'image' ? { attrs: { ...value.attrs, src: transform(value.attrs?.src ?? '') } } : {}),
    ...(value.content ? { content: value.content.map(child => replaceImages(child, transform)) } : {}),
  };
}

const tool = 'rounded border border-border-strong bg-panel px-2 py-1 text-sm hover:bg-panel-muted disabled:opacity-40';
const LocalImage = Image.extend({ parseHTML() { return []; } });

export function Editor({ cardId, lane, summary, initial, version, previews, docId, cardVersion }: {
  cardId: string; lane: Lane; summary: CardSummary | null; initial: JSONContent; version: string | null; previews: Record<string,string>;
  docId: string | null; cardVersion: string;
}) {
  const linked = docId;
  const [linkInput, setLinkInput] = useState('');
  const [linkStatus, setLinkStatus] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [known, setKnown] = useState(previews);
  const [currentVersion, setCurrentVersion] = useState(version);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const editor = useEditor({
    immediatelyRender: false,
    onUpdate: () => setDirty(true),
    editable: !docId,
    extensions: [StarterKit.configure({ heading: { levels: [1,2,3] }, link: { openOnClick: false, autolink: false, linkOnPaste: false }, blockquote: false, code: false, codeBlock: false, horizontalRule: false, strike: false, underline: false }), LocalImage.configure({ allowBase64: false }), TableKit],
    content: replaceImages(initial, src => src.startsWith('rnd-image:') ? previews[src.slice(10)] ?? src : ''),
    editorProps: { attributes: { class: `${styles.scratchpad} rounded-b-lg border border-t-0 border-border bg-panel` },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));
        if (!files.length) return false;
        void addFiles(files);
        return true;
      },
      handleDrop: (_view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []).filter(file => file.type.startsWith('image/'));
        if (!files.length) return false;
        event.preventDefault();
        void addFiles(files);
        return true;
      },
    },
  });

  async function updateDoc(input: string | null) {
    if (dirty || busy || linkBusy) return;
    setLinkBusy(true);
    editor?.setEditable(false, false);
    setLinkStatus(input === null ? 'Unlinking document…' : 'Saving document link…');
    let reloading = false;
    try {
      const result = await changeDoc(cardId, cardVersion, input);
      if (result.error) setLinkStatus(result.error);
      else { reloading = true; setLinkStatus('Document source changed. Reloading…'); window.location.reload(); }
    } catch { if (!reloading) setLinkStatus('Could not confirm the document change. Reload before trying again.'); }
    finally { if (!reloading) { if (!editor?.isDestroyed) editor?.setEditable(!linked, false); setLinkBusy(false); } }
  }

  async function addFiles(files: File[]) {
    if (!editor || busy || linked || linkBusy) return;
    setBusy(true);
    setStatus('Uploading image…');
    try {
      for (const file of files) {
        const form = new FormData();
        form.set('file', file);
        const response = await fetch(`/rnd/${cardId}/upload`, { method: 'POST', body: form });
        const result = await response.json() as { id?: string; url?: string; error?: string };
        if (result.error || !result.id || !result.url) { setStatus(result.error ?? 'Could not preview uploaded image. Reload the card.'); return; }
        setKnown(previous => ({ ...previous, [result.id!]: result.url! }));
        editor.chain().focus().setImage({ src: result.url, alt: file.name.slice(0, 500) }).run();
      }
      setStatus('Image added. Save the document to keep it in the scratchpad.');
    } catch { setStatus('Could not upload image.'); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }

  async function save() {
    if (!editor || busy || linked || linkBusy) return;
    const reverse = new Map(Object.entries(known).map(([id, url]) => [url, id]));
    const json = replaceImages(editor.getJSON(), src => {
      const id = reverse.get(src);
      return id ? `rnd-image:${id}` : src;
    });
    setBusy(true);
    setStatus('Saving…');
    editor.setEditable(false, false);
    try {
      // ProseMirror attributes have a null prototype. Send ordinary JSON objects.
      const result = await saveContent(cardId, currentVersion, JSON.parse(JSON.stringify(json)));
      if (result.error) setStatus(result.error);
      else { setCurrentVersion(result.version ?? null); setDirty(false); setStatus('Saved.'); }
    } catch { setStatus('Could not confirm the save. Reload before trying again.'); }
    finally {
      if (!editor.isDestroyed) editor.setEditable(!linked, false);
      setBusy(false);
    }
  }

  function link() {
    if (!editor) return;
    const href = window.prompt('Link URL (https://, http://, or mailto:)');
    if (!href) return;
    try {
      const url = new URL(href);
      if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) throw new Error();
      editor.chain().focus().setLink({ href }).run();
    } catch { setStatus('Enter a valid web or email link.'); }
  }

  return <div className="space-y-5">
    <section aria-label="Google Doc source" className="rounded-lg border border-border bg-panel p-4 space-y-2">
      <h2 className="font-semibold">Google Doc source</h2>
      {linked && <p className="text-sm">Linked document: <a className="underline" href={`https://docs.google.com/document/d/${linked}/edit`} target="_blank" rel="noopener noreferrer">Open in Google Docs</a></p>}
      <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void updateDoc(linkInput); }}>
        <input className="min-w-0 flex-1 rounded border border-border-strong bg-panel px-2 py-1 text-sm" aria-label="Google Docs link" type="url" required value={linkInput} onChange={event => setLinkInput(event.target.value)} placeholder="https://docs.google.com/document/d/…/edit" disabled={linkBusy || busy} />
        <button className={tool} disabled={linkBusy || busy || dirty || !linkInput}>{linked ? 'Replace link' : 'Attach link'}</button>
        {linked && <button type="button" className={tool} disabled={linkBusy || busy || dirty} onClick={() => void updateDoc(null)}>Unlink</button>}
      </form>
      {dirty && <p className="text-sm text-muted">Save or discard scratchpad changes before changing the source.</p>}
      {linkStatus && <p role="status" className="text-sm">{linkStatus}</p>}
    </section>
    <section aria-label="Card scratchpad">
    {linked && <p className="mb-2 text-sm text-muted">Scratchpad is read-only while a Google Doc is linked. Edit the source in Google Docs.</p>}
    <fieldset className="flex min-w-0 flex-wrap gap-1 rounded-t-lg border border-border bg-panel-muted p-2" disabled={busy || linkBusy || !editor || !!linked} aria-label="Formatting">
      <button className={tool} onClick={() => editor?.chain().focus().setParagraph().run()}>Text</button>
      {[1,2,3].map(level => <button key={level} className={tool} onClick={() => editor?.chain().focus().toggleHeading({ level: level as 1|2|3 }).run()}>H{level}</button>)}
      <button className={tool} onClick={() => editor?.chain().focus().toggleBold().run()}><strong>Bold</strong></button>
      <button className={tool} onClick={() => editor?.chain().focus().toggleItalic().run()}><em>Italic</em></button>
      <button className={tool} onClick={() => editor?.chain().focus().toggleBulletList().run()}>Bullets</button>
      <button className={tool} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>Numbers</button>
      <button className={tool} onClick={link}>Link</button>
      <button className={tool} onClick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>Table</button>
      <button className={tool} onClick={() => editor?.chain().focus().addRowAfter().run()}>Add row</button>
      <button className={tool} onClick={() => editor?.chain().focus().addColumnAfter().run()}>Add column</button>
      <button className={tool} onClick={() => editor?.chain().focus().deleteTable().run()}>Remove table</button>
      <button className={tool} onClick={() => input.current?.click()}>Image</button>
      <input ref={input} className="sr-only" type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple onChange={event => void addFiles(Array.from(event.target.files ?? []))} />
    </fieldset>
    <EditorContent editor={editor} />
    <div className="mt-3 flex items-center gap-3"><button className="rounded bg-accent-strong px-4 py-2 text-sm font-medium text-accent-foreground disabled:opacity-50" disabled={busy || linkBusy || !editor || !!linked} onClick={() => void save()}>Save document</button><span role="status" className="text-sm">{status}</span></div>
  </section><SummaryPanel cardId={cardId} lane={lane} initial={summary} version={currentVersion} dirty={dirty} editorBusy={busy} linked={!!linked} /></div>;
}
