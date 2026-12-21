"use server";

import { revalidatePath } from "next/cache";
import { boardAccess } from "@/lib/rnd/access";
import { parseChange } from "@/lib/rnd/board";

export async function changeCard(form: FormData): Promise<string | null> {
  const client = await boardAccess();
  if (typeof client === "string") return client;
  if (!(form instanceof FormData)) return "Invalid card request.";
  const args = parseChange(form);
  if (typeof args === "string") return args;
  const { error } = await client.rpc("change_rnd_card", args);
  if (error) {
    if (error.code === "P0002") return "The board changed. Reload before trying again.";
    if (error.code === "42501") return "You no longer have access to this board.";
    if (error.code.startsWith("22")) return "Invalid change. Check the title and lane.";
    return "Could not confirm the change. Reload to check before retrying.";
  }
  revalidatePath("/rnd");
  return null;
}
