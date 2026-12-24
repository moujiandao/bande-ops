// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { Editor } from './editor';
import { changeDoc } from './doc-actions';

const { useEditor, setEditable } = vi.hoisted(() => ({ useEditor: vi.fn(), setEditable: vi.fn() }));
vi.mock('@tiptap/react', () => ({ useEditor, EditorContent: () => <div data-testid="scratchpad" /> }));
vi.mock('@tiptap/starter-kit', () => ({ default: { configure: () => ({}) } }));
vi.mock('@tiptap/extension-image', () => ({ default: { extend: () => ({ configure: () => ({}) }) } }));
vi.mock('@tiptap/extension-table', () => ({ TableKit: {} }));
vi.mock('./doc-actions', () => ({ changeDoc: vi.fn() }));
vi.mock('./actions', () => ({ saveContent: vi.fn() }));
vi.mock('./summary-panel', () => ({ SummaryPanel: () => null }));

const docUrl = 'https://docs.google.com/document/d/abcdefghijklmnopqrstuvwxyz123456/edit';
const props = { cardId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', lane: 'ideas' as const, summary: null,
  initial: { type: 'doc', content: [] }, version: '2026-12-21T00:00:00Z', cardVersion: '2026-12-21T00:00:00Z', previews: {}, docId: null };

async function withEditor(run: (el: HTMLDivElement, attach: HTMLButtonElement) => Promise<void>) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const el = document.createElement('div'); document.body.append(el);
  const root = createRoot(el);
  try {
    await act(() => root.render(<Editor {...props} />));
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Google Docs link"]')!;
    await act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, docUrl); input.dispatchEvent(new Event('input', { bubbles: true })); });
    await run(el, [...el.querySelectorAll('button')].find(b => b.textContent === 'Attach link')!);
  } finally { await act(() => root.unmount()); el.remove(); }
}

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ''; });

it('holds link changes for a dirty draft and locks editing while saving the link', async () => {
  let update = () => {};
  useEditor.mockImplementation((opts: { onUpdate: () => void }) => { update = opts.onUpdate; return { setEditable, isDestroyed: false }; });
  await withEditor(async (el, attach) => {
    await act(() => update());
    expect(attach.disabled).toBe(true); expect(el.textContent).toContain('Save or discard scratchpad changes'); expect(changeDoc).not.toHaveBeenCalled();
  });
  let resolve!: (result: { error: string }) => void;
  vi.mocked(changeDoc).mockReturnValue(new Promise(done => { resolve = done; }));
  await withEditor(async (el, attach) => {
    await act(() => attach.click());
    expect(el.textContent).toContain('Saving document link…');
    expect(setEditable).toHaveBeenCalledWith(false, false);
    expect([...el.querySelectorAll('button')].find(b => b.textContent === 'Save document')?.disabled).toBe(true);
    await act(async () => resolve({ error: 'Denied' }));
    expect(setEditable).toHaveBeenLastCalledWith(true, false);
  });
});

it('keeps editor and link controls locked while reload is pending and restores them on thrown calls', async () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { reload });
  useEditor.mockReturnValue({ setEditable, isDestroyed: false });
  vi.mocked(changeDoc).mockResolvedValueOnce({});
  await withEditor(async (el, attach) => {
    await act(async () => { attach.click(); });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Document source changed. Reloading…');
    expect(setEditable).toHaveBeenCalledTimes(1);
    expect(setEditable).toHaveBeenCalledWith(false, false);
    expect(attach.disabled).toBe(true);
    expect(el.querySelector<HTMLInputElement>('input[aria-label="Google Docs link"]')?.disabled).toBe(true);
    expect(el.querySelector('fieldset')?.disabled).toBe(true);
    expect([...el.querySelectorAll('button')].find(b => b.textContent === 'Save document')?.disabled).toBe(true);
  });
  setEditable.mockClear();
  vi.mocked(changeDoc).mockRejectedValueOnce(new Error('network'));
  await withEditor(async (el, attach) => {
    await act(async () => { attach.click(); });
    expect(el.textContent).toContain('Could not confirm the document change');
    expect(setEditable).toHaveBeenLastCalledWith(true, false);
    expect(attach.disabled).toBe(false);
  });
});
