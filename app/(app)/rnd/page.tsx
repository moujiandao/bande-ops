import { boardAccess } from "@/lib/rnd/access";
import type { Card } from "@/lib/rnd/board";
import { Board } from "./board";

export default async function ProductResearch() {
  const client = await boardAccess();
  if (typeof client === "string") return <p role="alert">{client}</p>;
  const { data, error } = await client.rpc("read_rnd_board").returns<Card[]>();

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Product R&amp;D</h1>
      {error || !Array.isArray(data) ? (
        <p role="alert">Could not load the full board. <a className="underline" href="/rnd">Reload</a></p>
      ) : <Board cards={data} />}
    </div>
  );
}
