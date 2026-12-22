import { boardAccess } from "@/lib/rnd/access";
import type { Card } from "@/lib/rnd/board";
import { Board } from "./board";
import Link from "next/link";

export default async function ProductResearch() {
  const client = await boardAccess();
  if (typeof client === "string") return <p role="alert">{client}</p>;
  const { data, error } = await client.rpc("read_rnd_board").returns<Card[]>();

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Product R&amp;D</h1>
      {error || !Array.isArray(data) ? (
        <p role="alert">Could not load the full board. <Link className="underline" href="/rnd">Reload</Link></p>
      ) : <Board cards={data} />}
    </div>
  );
}
