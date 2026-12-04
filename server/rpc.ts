/** Steem RPC for server code: every node in VITE_STEEM_RPC_NODES at once, the first success wins. */

import type { Rpc } from "../src/lib/blogIndex.js";

export const OWNER = (process.env.VITE_OWNER_ACCOUNT || "blaze.apps").trim().toLowerCase();
const RPC_NODES = (process.env.VITE_STEEM_RPC_NODES || "https://api.steemit.com")
  .split(",")
  .map((n) => n.trim())
  .filter(Boolean);
const TIMEOUT = Number(process.env.VITE_STEEM_RPC_TIMEOUT) || 8000;

export const rpc: Rpc = <T>(method: string, params: unknown) =>
  Promise.any(
    RPC_NODES.map(async (node) => {
      const res = await fetch(node, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || "RPC error");
      return json.result as T;
    }),
  );

export function errorMessage(err: unknown): string {
  return err instanceof AggregateError ? "All Steem RPC nodes failed" : err instanceof Error ? err.message : "Failed";
}
