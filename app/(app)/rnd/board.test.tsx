// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Board } from "./board";
import { changeCard } from "./actions";

vi.mock("./actions", () => ({ changeCard: vi.fn().mockResolvedValue(null) }));
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

function dragEvent(type: string, transfer: DataTransfer) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });
  return event;
}

it("keeps the archive separate and submits the visible neighbor for an adjacent swap", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const card = { swimlane: "ideas" as const, is_archived: false, updated_at: "2026-12-01T00:00:00Z" };
  try {
    await act(() => root.render(<Board cards={[
      { ...card, id: "1", title: "First" },
      { ...card, id: "2", title: "Parked", is_archived: true },
      { ...card, id: "3", title: "Last" },
    ]} />));
    expect([...container.querySelectorAll("h2")].map(h => h.firstChild?.textContent))
      .toEqual(["Product Ideas", "Working with Supplier", "In Production", "Launched"]);
    expect(container.querySelector("details")?.open).toBe(false);
    expect(container.querySelector("details h3")?.textContent).toBe("Parked");
    const first = container.querySelector('form[aria-label="First"]')!;
    expect(first.querySelector<HTMLButtonElement>('[value="up"]')?.disabled).toBe(true);
    await act(() => first.querySelector<HTMLButtonElement>('[value="down"]')!.click());
    expect(Object.fromEntries(vi.mocked(changeCard).mock.calls[0][0])).toMatchObject({
      operation: "down", id: "1", neighbor: "3", updated_at: card.updated_at,
    });
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it("submits create, rename, move, archive and restore from the corresponding controls", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const card = { id: "1", title: "Idea", swimlane: "supplier" as const, updated_at: "2026-12-01T00:00:00Z" };
  async function click(label: string) {
    const button = [...container.querySelectorAll("button")].find(b => b.textContent === label)!;
    await act(() => button.click());
  }
  function submitted() {
    return Object.fromEntries(vi.mocked(changeCard).mock.calls.at(-1)![0]);
  }
  try {
    await act(() => root.render(<Board cards={[{ ...card, is_archived: false }]} />));
    container.querySelector("input")!.value = "New";
    await click("Add idea");
    expect(submitted()).toMatchObject({ operation: "create", title: "New" });
    container.querySelector("select")!.value = "production";
    await click("Move");
    expect(submitted()).toMatchObject({ operation: "move", destination: "production" });
    await click("Archive");
    expect(submitted()).toMatchObject({ operation: "archive", id: card.id });
    await click("Rename");
    container.querySelector<HTMLInputElement>('input[aria-label="Card title"]')!.value = "Revised";
    await click("Save");
    expect(submitted()).toMatchObject({ operation: "rename", title: "Revised" });
    await act(() => root.render(<Board cards={[{ ...card, is_archived: true }]} />));
    expect(container.querySelector("select")!.value).toBe("supplier");
    container.querySelector("select")!.value = "launched";
    await click("Restore");
    expect(submitted()).toMatchObject({ operation: "restore", destination: "launched" });
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it("keeps a rename draft when an adjacent move refreshes the card version", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const card = {
    id: "1",
    title: "Idea",
    swimlane: "ideas" as const,
    is_archived: false,
    updated_at: "2026-12-01T00:00:00Z",
  };
  try {
    await act(() => root.render(<Board cards={[card]} />));
    const rename = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Rename")!;
    await act(() => rename.click());
    const input = container.querySelector<HTMLInputElement>('input[aria-label="Card title"]')!;
    input.value = "Unfinished title";
    await act(() => root.render(<Board cards={[{ ...card, updated_at: "2026-12-02T00:00:00Z" }]} />));
    expect(input.value).toBe("Unfinished title");
    const save = container.querySelector<HTMLButtonElement>('button[value="rename"]')!;
    await act(() => save.click());
    expect(Object.fromEntries(vi.mocked(changeCard).mock.calls.at(-1)![0])).toMatchObject({
      operation: "rename",
      title: "Unfinished title",
      updated_at: card.updated_at,
    });
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('shows the current lane briefing badges using the saved content clock', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const card = { id: '1', title: 'Widget', swimlane: 'ideas' as const, is_archived: false,
    updated_at: '2026-12-21T00:00:02Z', content_updated_at: '2026-12-21T00:00:01Z',
    summary: { short_summary: 'Widget viability brief', summary_markdown: 'Details', model: 'deepseek-flash',
      source_updated_at: '2026-12-21T00:00:00Z', generated_at: '2026-12-21T00:00:00Z',
      checklist_json: [{ key: 'target', status: 'covered' as const, detail: 'Saved' },
        { key: 'competitors', status: 'missing' as const, detail: 'Absent' }] } };
  try {
    await act(() => root.render(<Board cards={[card]} />));
    expect(container.textContent).toContain('Widget viability brief');
    expect(container.textContent).toContain('Missing 1');
    expect(container.textContent).toContain('Stale');
    await act(() => root.render(<Board cards={[{ ...card, content_updated_at: card.summary.source_updated_at }]} />));
    expect(container.textContent).not.toContain('Stale');
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it.each([
  { from: "ideas" as const, to: "launched" as const },
  { from: "launched" as const, to: "supplier" as const },
])("drags a card from $from to $to using the versioned move action", async ({ from, to }) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let finish!: (value: string | null) => void;
  vi.mocked(changeCard).mockReset().mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  refresh.mockClear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const card = { id: "1", title: "Idea", swimlane: from, is_archived: false,
    updated_at: "2026-12-01T00:00:00Z" };
  const transfer = { setData: vi.fn(), getData: vi.fn().mockReturnValue(card.id),
    effectAllowed: "", dropEffect: "" } as unknown as DataTransfer;
  try {
    await act(() => root.render(<Board cards={[card]} />));
    const source = container.querySelector("li")!;
    const destination = [...container.querySelectorAll("section")].find(
      section => section.querySelector("h2")?.textContent?.includes(
        { ideas: "Product Ideas", supplier: "Working with Supplier",
          production: "In Production", launched: "Launched" }[to]))!;
    expect(source.draggable).toBe(true);
    await act(() => { source.dispatchEvent(dragEvent("dragstart", transfer)); });
    expect(transfer.setData).toHaveBeenCalledWith("text/plain", card.id);
    await act(() => { destination.dispatchEvent(dragEvent("dragover", transfer)); });
    expect(destination.className).toContain("ring-2");
    await act(() => { destination.dispatchEvent(dragEvent("drop", transfer)); });
    expect(destination.querySelector("h3")?.textContent).toBe("Idea");
    expect([...container.querySelectorAll('[role="status"]')].map(status => status.textContent))
      .toContain("Moving card…");
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => { finish(null); });
    expect(destination.querySelector('a[href="/rnd/1"]')).not.toBeNull();
    expect(destination.querySelector('button[value="move"]')).not.toBeNull();
    expect(Object.fromEntries(vi.mocked(changeCard).mock.calls.at(-1)![0])).toMatchObject({
      operation: "move", id: card.id, updated_at: card.updated_at, destination: to,
    });
    expect(refresh).toHaveBeenCalledOnce();
    await act(() => root.render(<Board cards={[{ ...card, swimlane: to,
      updated_at: "2026-12-02T00:00:00Z" }]} />));
    expect(destination.querySelector("h3")?.textContent).toBe("Idea");
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it.each(["conflict", "failure"])("shows a %s drag and returns the card to the refreshed saved lane", async (outcome) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(changeCard).mockReset();
  if (outcome === "conflict") vi.mocked(changeCard).mockResolvedValue("The board changed. Reload before trying again.");
  else vi.mocked(changeCard).mockRejectedValue(new Error("offline"));
  refresh.mockClear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const card = { id: "1", title: "Idea", swimlane: "ideas" as const,
    is_archived: false, updated_at: "2026-12-01T00:00:00Z" };
  const transfer = { setData: vi.fn(), getData: vi.fn().mockReturnValue(card.id),
    effectAllowed: "", dropEffect: "" } as unknown as DataTransfer;
  try {
    await act(() => root.render(<Board cards={[card]} />));
    await act(() => { container.querySelector("li")!.dispatchEvent(dragEvent("dragstart", transfer)); });
    const destination = container.querySelectorAll("section")[2];
    await act(async () => { destination.dispatchEvent(dragEvent("drop", transfer)); });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      outcome === "conflict" ? "board changed" : "Could not confirm the move");
    expect(container.querySelectorAll("section")[0].querySelector("h3")?.textContent).toBe("Idea");
    expect(destination.querySelector("h3")).toBeNull();
    expect(refresh).toHaveBeenCalledOnce();
    await act(() => root.render(<Board cards={[{ ...card, swimlane: "supplier",
      updated_at: "2026-12-02T00:00:00Z" }]} />));
    expect(container.querySelectorAll("section")[1].querySelector("h3")?.textContent).toBe("Idea");
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
