import { requireUser } from "@/lib/auth/guard";
import { createClient } from "@/lib/supabase/server";

export async function boardAccess() {
  const user = await requireUser();
  const client = await createClient();
  // The shell falls back to staff if the profile lookup failed.
  const { data, error } = await client.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (error) return "Could not verify board access. Reload and try again.";
  if (data?.role !== "owner" && data?.role !== "staff") {
    return "Product R&D requires an owner or staff profile.";
  }
  return client;
}
