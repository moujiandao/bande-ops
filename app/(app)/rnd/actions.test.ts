import { beforeEach, expect, it, vi } from "vitest";
import { changeCard } from "./actions";

const { requireUser, createClient, rpc, profile, revalidatePath } = vi.hoisted(() => ({
  requireUser: vi.fn(), createClient: vi.fn(), rpc: vi.fn(), profile: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock("@/lib/auth/guard", () => ({ requireUser }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath }));

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const updated_at = "2026-12-19T01:02:03.123456+00:00";
function request(operation: string, extra: Record<string, string> = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ operation, id, updated_at, ...extra })) form.set(key, value);
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  requireUser.mockResolvedValue({ id, role: "staff" });
  profile.mockResolvedValue({ data: { role: "staff" } });
  const client = {
    from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(), maybeSingle: profile, rpc,
  };
  createClient.mockResolvedValue(client);
  rpc.mockResolvedValue({ error: null });
});

it("propagates the login redirect before parsing the request", async () => {
  requireUser.mockRejectedValue(new Error("redirect"));
  await expect(changeCard(request("invalid"))).rejects.toThrow("redirect");
  expect(createClient).not.toHaveBeenCalled();
});

it.each([null, { role: "guest" }])("denies shell fallback staff without a known profile", async (data) => {
  profile.mockResolvedValue({ data });
  expect(await changeCard(request("create", { title: "Idea" }))).toMatch(/profile/);
  expect(rpc).not.toHaveBeenCalled();
});

it.each(["owner", "staff"])("allows %s to create without caller-supplied metadata", async (role) => {
  profile.mockResolvedValue({ data: { role } });
  expect(await changeCard(request("create", { title: " Idea ", created_by: id, position: "2" }))).toBeNull();
  expect(rpc).toHaveBeenCalledWith("change_rnd_card", { operation: "create", new_title: "Idea" });
  expect(revalidatePath).toHaveBeenCalledWith("/rnd");
});

it("preserves microsecond precision and reports stale writes", async () => {
  rpc.mockResolvedValue({ error: { code: "P0002" } });
  expect(await changeCard(request("restore", { destination: "supplier" }))).toMatch(/Reload/);
  expect(rpc).toHaveBeenCalledWith("change_rnd_card", {
    operation: "restore", card_id: id, expected_update: updated_at, destination: "supplier",
  });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it.each([
  request("rename", { title: "  " }), request("create", { title: "a".repeat(201) }),
  request("move", { destination: "constructor" }), request("down", { neighbor: id }),
  request("archive", { updated_at: "now" }), request("up", { id: "bad" }), request("delete"),
])("rejects malformed input before writing", async (form) => {
  expect(await changeCard(form)).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});
