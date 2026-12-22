/** Offline Base-like chain (5 blocks per second) served by several scripted RPC operators. */
import { AUTHORIZATION_CANCELED_TOPIC, AUTHORIZATION_USED_TOPIC } from "../src/check.js";
import { NETWORKS } from "../src/config.js";
import type { PaymentInput } from "../src/input.js";
import type { FetchLike } from "../src/rpc.js";
import { ERC20_TRANSFER_EVENT_TOPIC } from "@nec/adapter-x402";

export const T0 = 1_700_000_000;
export const HEAD = 1_000_000;
export const FINALIZED = 994_000;
/** Unix seconds of a block. */
export const timeOf = (block: number) => T0 + Math.floor(block / 5);

const NET = NETWORKS["eip155:84532"];
export const SOURCE_IDS = NET.sources.map((s) => s.id);
export const PAYER = `0x${"a1".repeat(20)}`;
export const PAYEE = `0x${"b2".repeat(20)}`;
export const OTHER = `0x${"c3".repeat(20)}`;
export const NONCE = `0x${"5e".repeat(32)}`;
export const TX = `0x${"7a".repeat(32)}`;
export const AMOUNT = "10000";

export const input = (over: Partial<PaymentInput> = {}): PaymentInput => ({
  networkId: "eip155:84532", asset: NET.usdc, payer: PAYER, payTo: PAYEE, amount: AMOUNT, nonce: NONCE,
  validAfter: String(timeOf(980_000)), validBefore: String(timeOf(985_000)), ...over,
});

const hex = (n: number | bigint) => `0x${n.toString(16)}`;
const topic = (address: string) => `0x${address.slice(2).padStart(64, "0")}`;
const word = (n: string) => `0x${BigInt(n).toString(16).padStart(64, "0")}`;
export const hashOf = (block: number, fork = 0) => `0x${fork.toString(16).padStart(8, "0")}${block.toString(16).padStart(56, "0")}`;

export interface Log { address: string; topics: string[]; data: string }
export const usedLog = (nonce = NONCE, payer = PAYER): Log => ({ address: NET.usdc, topics: [AUTHORIZATION_USED_TOPIC, topic(payer), nonce], data: "0x" });
export const canceledLog = (): Log => ({ address: NET.usdc, topics: [AUTHORIZATION_CANCELED_TOPIC, topic(PAYER), NONCE], data: "0x" });
export const transferLog = (to = PAYEE, amount = AMOUNT, from = PAYER, address: string = NET.usdc): Log =>
  ({ address, topics: [ERC20_TRANSFER_EVENT_TOPIC, topic(from), topic(to)], data: word(amount) });

export interface Tx { block: number; logs: Log[]; hash?: string; reverted?: boolean }

/** What one operator sees. Operators share the truth unless a test changes one view. */
export interface View {
  head: number; finalized: number; chainId: number; maxRange: number;
  /** Blocks >= forkFrom belong to another branch. */
  forkFrom: number;
  tx: Tx | undefined;
  /** Headers, receipts and logs below this block are gone; logs answer [] and receipts null, as real nodes do. */
  prunedBelow: number;
}
export type Answer = { result: unknown } | { error: { code: number; message: string } } | { http: number } | { body: string } | "drop" | "hang";
export type Fault = (method: string, params: any[], normal: Answer) => Answer;

export class FakeChain {
  readonly views: Record<string, View> = {};
  readonly faults: Record<string, Fault> = {};
  readonly calls: { source: string; method: string; params: any[] }[] = [];

  constructor(tx?: Tx, base: Partial<View> = {}) {
    for (const id of SOURCE_IDS) {
      this.views[id] = { head: HEAD, finalized: FINALIZED, chainId: 84532, maxRange: 10_000, forkFrom: Infinity, prunedBelow: 0, tx, ...base };
    }
  }

  readonly fetch: FetchLike = async (url, init) => {
    const source = NET.sources.find((s) => s.url === url);
    if (!source) throw new Error(`unexpected url ${url}`);
    const { id, method, params } = JSON.parse(init.body as string);
    this.calls.push({ source: source.id, method, params });
    const normal = this.answer(this.views[source.id]!, method, params);
    const answer = this.faults[source.id]?.(method, params, normal) ?? normal;
    if (answer === "drop") throw new TypeError("fetch failed");
    if (answer === "hang") return new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)));
    // An error status with a perfectly plausible "unused" body: the status must win.
    if ("http" in answer) return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: `0x${"0".repeat(64)}` }), { status: answer.http });
    if ("body" in answer) return new Response(answer.body);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, ...answer }));
  };

  private answer(v: View, method: string, params: any[]): Answer {
    const fork = (n: number) => (n >= v.forkFrom ? 1 : 0);
    const error = (message: string): Answer => ({ error: { code: -32000, message } });
    const tx = v.tx && v.tx.block <= v.head ? v.tx : undefined;
    const txHash = tx?.hash ?? TX;
    const logs = tx === undefined || tx.reverted ? [] : tx.logs.map((log, i) => ({
      ...log, blockNumber: hex(tx.block), blockHash: hashOf(tx.block, fork(tx.block)), transactionHash: txHash,
      transactionIndex: "0x0", logIndex: hex(i + 3), removed: false,
    }));
    switch (method) {
      case "eth_chainId": return { result: hex(v.chainId) };
      case "eth_getBlockByNumber": {
        const n = params[0] === "latest" ? v.head : params[0] === "finalized" ? v.finalized : Number(params[0]);
        if (n > v.head) return { result: null };
        if (n < v.prunedBelow) return error("pruned history unavailable");
        return { result: header(n, fork(n)) };
      }
      case "eth_call": {
        const n = Number(BigInt(`0x${params[1].blockHash.slice(10)}`));
        if (n > v.head || hashOf(n, fork(n)) !== params[1].blockHash) return error("hash is not currently canonical");
        const consumed = logs.some((l) => l.topics.length === 3 && l.topics[0] !== ERC20_TRANSFER_EVENT_TOPIC
          && params[0].data === `0xe94a0102${l.topics[1]!.slice(2)}${l.topics[2]!.slice(2)}`);
        return { result: `0x${"0".repeat(63)}${consumed && tx!.block <= n ? 1 : 0}` };
      }
      case "eth_getTransactionReceipt": {
        if (tx === undefined || params[0] !== txHash || tx.block < v.prunedBelow) return { result: null };
        return { result: {
          transactionHash: txHash, transactionIndex: "0x0", blockHash: hashOf(tx.block, fork(tx.block)), blockNumber: hex(tx.block),
          from: OTHER, to: NET.usdc, contractAddress: null, status: tx.reverted ? "0x0" : "0x1", gasUsed: "0x1", cumulativeGasUsed: "0x1",
          logsBloom: `0x${"0".repeat(512)}`, logs,
        } };
      }
      case "eth_getLogs": {
        const [from, to] = [Number(params[0].fromBlock), Number(params[0].toBlock)];
        if (to - from + 1 > v.maxRange) return error("block range too large");
        const [kinds, payer, nonce] = params[0].topics;
        return { result: logs.filter((l) => tx!.block >= from && tx!.block <= to && tx!.block >= v.prunedBelow
          && l.address === params[0].address && kinds.includes(l.topics[0]) && l.topics[1] === payer && l.topics[2] === nonce) };
      }
      default: return error("method not found");
    }
  }
}

export function header(n: number, fork = 0, timestamp = timeOf(n)) {
  const zero = `0x${"0".repeat(64)}`;
  return {
    hash: hashOf(n, fork), parentHash: zero, number: hex(n), timestamp: hex(timestamp), stateRoot: zero, transactionsRoot: zero,
    receiptsRoot: zero, miner: OTHER, gasUsed: "0x0", gasLimit: "0x1", logsBloom: `0x${"0".repeat(512)}`, extraData: "0x", transactions: [],
  };
}
