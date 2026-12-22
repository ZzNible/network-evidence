/**
 * One read-only JSON-RPC source. Every answer goes through the strict parsers
 * of @nec/resolver-evm; anything missing, malformed or oversized throws, so a
 * failure can never be read as "not used" or "not found".
 */
import { parseBlockResult, parseChainIdResult, parseLog, parseReceiptResult, scanRpcEnvelope } from "@nec/resolver-evm";
import type { EvmBlockObservation, EvmLogObservation, EvmReceiptObservation } from "@nec/resolver-evm";

import type { RpcSource } from "./config.js";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 2_000_000;
/** keccak256("authorizationState(address,bytes32)")[0..4]; pinned, re-derived in the tests. */
export const AUTHORIZATION_STATE_SELECTOR = "0xe94a0102";

const word = (hex: string) => hex.slice(2).padStart(64, "0");
const quantity = (n: bigint) => `0x${n.toString(16)}`;

async function readBounded(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("empty response");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error("response too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export class RpcClient {
  private nextId = 1;

  constructor(readonly source: RpcSource, private readonly fetchFn: FetchLike, private readonly signal: AbortSignal,
    private readonly retryDelayMs = 400) {}

  private async once(method: string, params: unknown[]): Promise<string> {
    const id = this.nextId++;
    const response = await this.fetchFn(this.source.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.any([this.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    });
    const text = await readBounded(response);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const envelope = scanRpcEnvelope(text);
    if (envelope.kind !== "result" || envelope.id !== id) throw new Error("RPC error or unbound response");
    return envelope.resultText;
  }

  /** One retry: public endpoints rate-limit and balance across nodes that lag each other. */
  private async call(method: string, params: unknown[]): Promise<string> {
    try {
      return await this.once(method, params);
    } catch (error) {
      if (this.signal.aborted) throw error;
      await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
      if (this.signal.aborted) throw error;
      return this.once(method, params);
    }
  }

  async chainId(): Promise<bigint> {
    return parseChainIdResult(await this.call("eth_chainId", [])).chainId;
  }

  async block(at: "finalized" | "latest" | bigint): Promise<EvmBlockObservation> {
    const block = parseBlockResult(await this.call("eth_getBlockByNumber", [typeof at === "bigint" ? quantity(at) : at, false]));
    if (block === null) throw new Error("block unavailable");
    if (typeof at === "bigint" && block.number !== at) throw new Error("wrong block returned");
    return block;
  }

  /** EIP-3009 state at one exact block. EIP-1898 hash addressing fails instead of drifting if that block was reorged out. */
  async authorizationState(token: string, payer: string, nonce: string, blockHash: string): Promise<boolean> {
    const raw: unknown = JSON.parse(await this.call("eth_call", [
      { to: token, data: AUTHORIZATION_STATE_SELECTOR + word(payer) + word(nonce) },
      { blockHash, requireCanonical: true },
    ]));
    // Exactly one ABI bool. "0x" (no code, wrong chain) is not "unused".
    if (raw === `0x${"0".repeat(64)}`) return false;
    if (raw === `0x${"0".repeat(63)}1`) return true;
    throw new Error("authorizationState did not return a boolean");
  }

  /** null = this source does not have it. Public nodes prune, so null is never proof of absence. */
  async receipt(txHash: string): Promise<EvmReceiptObservation | null> {
    const receipt = parseReceiptResult(await this.call("eth_getTransactionReceipt", [txHash]));
    if (receipt === null) return null;
    const bound = receipt.transactionHash === txHash && receipt.logs.every((log) =>
      !log.removed && log.transactionHash === txHash && log.blockHash === receipt.blockHash && log.blockNumber === receipt.blockNumber);
    if (!bound || (receipt.status === "reverted" && receipt.logs.length > 0)) throw new Error("incoherent receipt");
    return receipt;
  }

  async logs(token: string, topics: unknown[], fromBlock: bigint, toBlock: bigint): Promise<EvmLogObservation[]> {
    // No blind retry here: the caller shrinks the range instead.
    const raw: unknown = JSON.parse(await this.once("eth_getLogs", [
      { address: token, fromBlock: quantity(fromBlock), toBlock: quantity(toBlock), topics },
    ]));
    if (!Array.isArray(raw)) throw new Error("logs must be an array");
    return raw.map((entry, i) => parseLog(entry, `logs[${i}]`));
  }
}
