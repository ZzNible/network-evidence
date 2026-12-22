/**
 * check_payment_outcome: what the chain says about ONE EIP-3009 authorization.
 *
 * Rules that keep a wrong "sign again" from ever being produced:
 *  - a reading counts only when at least MIN_SOURCES operators gave it, and no
 *    operator that answered contradicts it;
 *  - state and time are read at the same block, addressed by hash;
 *  - expiry is decided by a FINALIZED block timestamp, never by a local clock;
 *  - authorizationState=true means used OR canceled; only the event tells which;
 *  - not finding an event proves nothing;
 *  - a given txHash must not contradict the fields: a wrong nonce or payer is
 *    "unused" too, and would otherwise look like a payment that never happened.
 * Everything else is `unknown`.
 */
import { interpretObservedEffect } from "@nec/adapter-x402";
import type { EvmBlockObservation, EvmLogObservation, EvmReceiptObservation } from "@nec/resolver-evm";

import { MIN_SOURCES } from "./config.js";
import { parsePaymentInput } from "./input.js";
import type { PaymentQuery } from "./input.js";
import { RpcClient } from "./rpc.js";
import type { FetchLike } from "./rpc.js";

/** keccak256 of the EIP-3009 event signatures; pinned, re-derived in the tests. */
export const AUTHORIZATION_USED_TOPIC = "0x98de503528ee59b575ef0c0a2576a82497bfc029a5685b209e9ec333479b10a5";
export const AUTHORIZATION_CANCELED_TOPIC = "0x1cdd46ff242716cdaa72d159d339a485b3438398348d68f09d7c8c0a59353d81";

export const CALL_DEADLINE_MS = 45_000;
const MAX_LOG_QUERIES_PER_SOURCE = 40;
const MIN_LOG_RANGE = 25n;
const TIME_SEARCH_TOLERANCE_SECONDS = 30n;
const MAX_TIME_SEARCH_STEPS = 60;

export type Status = "settled" | "can_still_settle" | "cannot_settle" | "mismatch" | "unknown";

export type Reason =
  | "transfer_confirmed_finalized" | "transfer_confirmed_not_finalized"
  | "authorization_unused_and_valid" | "authorization_unused_not_yet_valid"
  | "expired_unused_finalized" | "canceled_finalized"
  | "transfer_details_differ" | "validity_window_differs"
  | "sources_unavailable" | "sources_disagree" | "chain_reorganized" | "expiry_not_finalized" | "cancellation_not_finalized"
  | "nonce_consumed_event_not_found" | "transaction_not_confirmed" | "incoherent_evidence"
  | "transaction_does_not_match_fields" | "given_transaction_unavailable";

export interface BlockRef {
  readonly number: string;
  readonly hash: string;
  /** Block time in unix seconds. Absent when sources have pruned that header. */
  readonly timestamp?: string;
}

export interface EvidenceItem {
  readonly check: string;
  readonly result: string;
  readonly sources: readonly string[];
  readonly block?: BlockRef;
}

export interface PaymentOutcome {
  readonly status: Status;
  readonly reason: Reason;
  readonly nextStep: string;
  readonly networkId: string;
  readonly txHash?: string;
  readonly block?: BlockRef & { readonly finalized: boolean };
  readonly serviceDelivery: "not_checked";
  readonly evidence: readonly EvidenceItem[];
}

const KEEP = "Do not sign a new payment.";
/** The verdict covers one authorization. Another one may have paid for the same purchase, and this tool cannot see it. */
const OTHERS = "Before signing again, check that no other authorization was signed for the same purchase. If you cannot tell, ask a human.";
const NEXT_STEP: Readonly<Record<Reason, string>> = {
  transfer_confirmed_finalized: "You already paid: do not pay again. Ask the service for the result and give it this txHash. This does not prove the service was delivered.",
  transfer_confirmed_not_finalized: "The payment is on chain but its block is not finalized yet: do not pay again. Ask the service for the result with this txHash, and check again later for finality. This does not prove the service was delivered.",
  authorization_unused_and_valid: `${KEEP} The old one can still be executed. Re-send the same signed payment to the same service, or check again after validBefore.`,
  authorization_unused_not_yet_valid: `${KEEP} The old one becomes executable after validAfter. Check again later.`,
  expired_unused_finalized: `This authorization was never executed and can no longer be. ${OTHERS}`,
  canceled_finalized: `This authorization was canceled on chain and can no longer be executed. ${OTHERS}`,
  transfer_details_differ: `${KEEP} This nonce was used for a transfer with a different recipient or amount. Compare your input with the payment you actually signed, then ask a human.`,
  validity_window_differs: `${KEEP} This nonce was used outside the validity window you gave, so the input is not the payment that was signed. Copy the fields from the original payment and check again.`,
  sources_unavailable: `${KEEP} Too few independent RPC operators answered. Check again in a minute.`,
  sources_disagree: `${KEEP} RPC operators contradict each other. Check again in a minute.`,
  chain_reorganized: `${KEEP} The chain view changed during the check. You may already have paid. Check again in a minute.`,
  expiry_not_finalized: `${KEEP} The authorization looks expired and unused, but that is not finalized yet. Check again in about 30 minutes.`,
  cancellation_not_finalized: `${KEEP} The authorization looks canceled, but that is not finalized yet. Check again in about 30 minutes.`,
  nonce_consumed_event_not_found: `${KEEP} The nonce was used or canceled, but the event was not found, so which one is not known. You may already have paid. If the service gave a transaction hash, check again with txHash.`,
  transaction_not_confirmed: `${KEEP} A matching transaction was seen, but not confirmed by enough independent operators. You may already have paid. Check again in a minute.`,
  incoherent_evidence: `${KEEP} The on-chain data is not coherent with a normal USDC authorization. You may already have paid. Ask a human.`,
  transaction_does_not_match_fields: `${KEEP} The fields do not match this transaction: copy them again from the payment that was signed, then check again. You may already have paid.`,
  given_transaction_unavailable: `${KEEP} The given transaction could not be read, so the fields could not be checked against it. Check again in a minute. If it stays unavailable, copy the fields again from the payment that was signed and check without txHash.`,
};

// --- agreement between sources ------------------------------------------------

interface Reading<T> { readonly rpc: RpcClient; readonly value: T }
type Agreement<T> =
  | { readonly kind: "agreed"; readonly value: T; readonly sources: string[] }
  | { readonly kind: "disagree"; readonly sources: string[] }
  | { readonly kind: "too_few"; readonly sources: string[] };

/** Every source is asked; those that fail or answer malformed data give no reading at all. */
async function readAll<T>(rpcs: readonly RpcClient[], read: (rpc: RpcClient) => Promise<T>): Promise<Reading<T>[]> {
  const settled = await Promise.allSettled(rpcs.map(async (rpc) => ({ rpc, value: await read(rpc) })));
  return settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
}

/** One dissenting answer is enough to refuse, even against a majority. */
function agree<T>(readings: readonly Reading<T>[], key: (value: T) => string): Agreement<T> {
  const sources = readings.map((r) => r.rpc.source.id);
  if (new Set(readings.map((r) => key(r.value))).size > 1) return { kind: "disagree", sources };
  if (new Set(readings.map((r) => r.rpc.source.operator)).size < MIN_SOURCES) return { kind: "too_few", sources };
  return { kind: "agreed", value: readings[0]!.value, sources };
}

class Undetermined extends Error {
  constructor(readonly reason: Reason, readonly txHash?: string) { super(reason); }
}

function must<T>(agreement: Agreement<T>, tooFew: Reason = "sources_unavailable", txHash?: string): { value: T; sources: string[] } {
  if (agreement.kind === "agreed") return agreement;
  throw new Undetermined(agreement.kind === "disagree" ? "sources_disagree" : tooFew, txHash);
}

const blockKey = (b: EvmBlockObservation) => `${b.number}/${b.hash}/${b.timestamp}`;
const blockRef = (b: EvmBlockObservation): BlockRef => ({ number: b.number.toString(), hash: b.hash, timestamp: b.timestamp.toString() });
const max = (a: bigint, b: bigint) => (a > b ? a : b);
const min = (a: bigint, b: bigint) => (a < b ? a : b);

// --- one transaction ------------------------------------------------------------

type TxReading =
  | { readonly kind: "reverted" | "unrelated" | "canceled" | "incoherent" }
  | { readonly kind: "used"; readonly to: string; readonly amount: string };

const addressTopic = (address: string) => `0x${address.slice(2).padStart(64, "0")}`;

function authorizationLogs(logs: readonly EvmLogObservation[], q: PaymentQuery): EvmLogObservation[] {
  return logs.filter((log) => !log.removed && log.address === q.asset && log.topics.length === 3
    && (log.topics[0] === AUTHORIZATION_USED_TOPIC || log.topics[0] === AUTHORIZATION_CANCELED_TOPIC)
    && log.topics[1] === addressTopic(q.payer) && log.topics[2] === q.nonce);
}

/**
 * USDC emits AuthorizationUsed and then, immediately, the Transfer it paid for.
 * Only that next log is accepted: in a batch, another transfer of the same
 * amount to the same payee belongs to somebody else's authorization.
 */
export function readTransaction(receipt: EvmReceiptObservation, q: PaymentQuery): TxReading {
  if (receipt.status !== "success") return { kind: "reverted" };
  const events = authorizationLogs(receipt.logs, q);
  if (events.length === 0) return { kind: "unrelated" };
  if (events.length > 1) return { kind: "incoherent" };
  const event = events[0]!;
  if (event.topics[0] === AUTHORIZATION_CANCELED_TOPIC) return { kind: "canceled" };
  const next = receipt.logs.filter((log) => log.logIndex === event.logIndex + 1n);
  if (next.length !== 1) return { kind: "incoherent" };
  const log = next[0]!;
  const transfer = interpretObservedEffect({
    id: "transfer", type: "evm.log", basis: ["source_observation"], evidence: [],
    fields: { address: log.address, topics: [...log.topics], data: log.data, removed: log.removed },
  });
  if (transfer.status !== "transfer" || transfer.observation.asset !== q.asset || transfer.observation.from !== q.payer) {
    return { kind: "incoherent" };
  }
  return { kind: "used", to: transfer.observation.to, amount: transfer.observation.amount };
}

// --- event search -----------------------------------------------------------------

/** A block whose time is within tolerance of `target`, on the requested side of it. Locates only; proves nothing. */
async function blockNear(rpc: RpcClient, target: bigint, side: "before" | "after", top: EvmBlockObservation): Promise<bigint> {
  if (top.timestamp <= target) return top.number;
  let lo = { number: 0n, timestamp: 0n };
  let hi = { number: top.number, timestamp: top.timestamp };
  // The first estimate uses the recent block rate; afterwards alternate with plain bisection.
  const recent = await rpc.block(max(0n, top.number - 1_000n));
  let guess = top.timestamp > recent.timestamp
    ? top.number - ((top.timestamp - target) * (top.number - recent.number)) / (top.timestamp - recent.timestamp)
    : top.number / 2n;
  for (let step = 0; step < MAX_TIME_SEARCH_STEPS && hi.number - lo.number > 1n; step++) {
    const at = min(hi.number - 1n, max(lo.number + 1n, guess));
    const block = await rpc.block(at);
    if (block.timestamp <= target) lo = block; else hi = block;
    if (side === "before" && lo === block && target - block.timestamp <= TIME_SEARCH_TOLERANCE_SECONDS) break;
    if (side === "after" && hi === block && block.timestamp - target <= TIME_SEARCH_TOLERANCE_SECONDS) break;
    guess = step % 2 === 0 && lo.number > 0n && hi.timestamp > lo.timestamp
      ? lo.number + ((target - lo.timestamp) * (hi.number - lo.number)) / (hi.timestamp - lo.timestamp)
      : (lo.number + hi.number) / 2n;
  }
  return side === "before" ? lo.number : hi.number;
}

interface SearchResult { readonly hashes: string[]; readonly complete: boolean }

/** Newest first, bounded. Shrinks the span when an endpoint refuses it. */
async function searchRange(rpc: RpcClient, q: PaymentQuery, from: bigint, to: bigint): Promise<SearchResult> {
  const topics = [[AUTHORIZATION_USED_TOPIC, AUTHORIZATION_CANCELED_TOPIC], addressTopic(q.payer), q.nonce];
  let range = rpc.source.maxLogRange;
  let high = to;
  for (let used = 0; used < MAX_LOG_QUERIES_PER_SOURCE && high >= from; used++) {
    const low = max(from, high - range + 1n);
    try {
      const found = authorizationLogs(await rpc.logs(q.asset, topics, low, high), q);
      if (found.length > 0) return { hashes: [...new Set(found.map((log) => log.transactionHash))], complete: true };
      high = low - 1n;
    } catch {
      range /= 2n;
      if (range < MIN_LOG_RANGE) return { hashes: [], complete: false };
    }
  }
  return { hashes: [], complete: high < from };
}

interface Bounds { readonly afterBlock?: bigint; readonly top: EvmBlockObservation }

/**
 * Find the transaction that consumed the nonce. One source is enough here:
 * whatever it finds is confirmed independently afterwards, and finding nothing
 * leads to `unknown`, whether or not the search was complete.
 */
async function findTransaction(rpcs: readonly RpcClient[], q: PaymentQuery, bounds: Bounds, evidence: EvidenceItem[]): Promise<string | undefined> {
  const complete: string[] = [];
  const incomplete: string[] = [];
  for (const rpc of [...rpcs].sort((a, b) => Number(b.source.maxLogRange - a.source.maxLogRange))) {
    try {
      let from: bigint;
      let to = bounds.top.number;
      if (bounds.afterBlock !== undefined) {
        from = bounds.afterBlock + 1n;
      } else {
        if (q.validBefore < bounds.top.timestamp) to = await blockNear(rpc, q.validBefore, "after", bounds.top);
        from = q.validAfter < bounds.top.timestamp ? await blockNear(rpc, q.validAfter, "before", bounds.top) : 0n;
      }
      const result = await searchRange(rpc, q, from, to);
      if (result.hashes.length > 1) throw new Undetermined("incoherent_evidence");
      if (result.hashes.length === 1) {
        evidence.push({ check: "event_search", result: "event found", sources: [rpc.source.id] });
        return result.hashes[0];
      }
      (result.complete ? complete : incomplete).push(rpc.source.id);
    } catch (error) {
      if (error instanceof Undetermined) throw error;
      incomplete.push(rpc.source.id);
    }
  }
  if (complete.length > 0) evidence.push({ check: "event_search", result: "no event in the validity window (not proof of absence)", sources: complete });
  if (incomplete.length > 0) evidence.push({ check: "event_search", result: "search incomplete", sources: incomplete });
  return undefined;
}

// --- decision -----------------------------------------------------------------------

type Verdict = Pick<PaymentOutcome, "status" | "reason" | "txHash" | "block">;

interface ConfirmedTx { readonly tx: TxReading; readonly receipt: EvmReceiptObservation; readonly sources: string[] }

interface TxView {
  /** What each operator that has the receipt says it is, usable for state reads or not. */
  readonly kinds: ReadonlySet<TxReading["kind"]>;
  /** Present when at least two usable operators returned the same receipt. */
  readonly confirmed?: ConfirmedTx;
}

async function viewTransaction(asked: readonly RpcClient[], usable: readonly RpcClient[], txHash: string, q: PaymentQuery): Promise<TxView> {
  const readings = (await readAll(asked, (rpc) => rpc.receipt(txHash)))
    .flatMap((r) => (r.value === null ? [] : [{ rpc: r.rpc, value: r.value }]));
  const kinds = new Set(readings.map((r) => readTransaction(r.value, q).kind));
  const agreement = agree(readings.filter((r) => usable.includes(r.rpc)),
    (r) => JSON.stringify([r.blockHash, r.blockNumber.toString(), r.status, readTransaction(r, q)]));
  if (agreement.kind === "disagree") throw new Undetermined("sources_disagree", txHash);
  if (agreement.kind !== "agreed") return { kinds };
  return { kinds, confirmed: { tx: readTransaction(agreement.value, q), receipt: agreement.value, sources: agreement.sources } };
}

async function decide(q: PaymentQuery, all: readonly RpcClient[], evidence: EvidenceItem[]): Promise<Verdict> {
  // 1. Identity and heads. A source on another chain or with impossible heads is dropped here, before it says anything.
  const heads = await readAll(all, async (rpc) => {
    const [chainId, finalized, latest] = await Promise.all([rpc.chainId(), rpc.block("finalized"), rpc.block("latest")]);
    if (chainId !== q.network.chainId) throw new Error("wrong chain");
    if (finalized.number > latest.number || finalized.timestamp > latest.timestamp) throw new Error("impossible heads");
    return { finalized, latest };
  });
  const rpcs = heads.map((h) => h.rpc);
  evidence.push({ check: "sources", result: `${rpcs.length} of ${all.length} RPC operators usable`, sources: rpcs.map((r) => r.source.id) });
  if (rpcs.length < MIN_SOURCES) throw new Undetermined("sources_unavailable");

  // 2. The highest finalized block and head that two operators vouch for, with the nonce state at exactly those blocks.
  // One operator running ahead cannot advance them, and one stale node (seen live: 30 hours behind) cannot hold them back.
  const vouched = (heights: bigint[]) => heights.sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))[MIN_SOURCES - 1]!;
  const finalizedAt = vouched(heads.map((h) => h.value.finalized.number));
  const latestAt = vouched(heads.map((h) => h.value.latest.number));
  const stateAt = async (number: bigint) => {
    const block = must(agree(await readAll(rpcs, (rpc) => rpc.block(number)), blockKey));
    const used = must(agree(await readAll(rpcs, (rpc) => rpc.authorizationState(q.asset, q.payer, q.nonce, block.value.hash)), String));
    return { block: block.value, used: used.value, sources: used.sources };
  };
  const [finalized, latest] = await Promise.all([stateAt(finalizedAt), stateAt(latestAt)]);
  for (const [name, at] of [["finalized", finalized], ["latest", latest]] as const) {
    evidence.push({ check: `authorization_state_${name}`, result: at.used ? "used_or_canceled" : "unused", sources: at.sources, block: blockRef(at.block) });
  }
  // Time never runs backwards and a consumed nonce is never released.
  if (latest.block.timestamp < finalized.block.timestamp || (finalized.used && !latest.used)) throw new Undetermined("incoherent_evidence");

  // 3. The caller's transaction hash: may carry the event, and must not contradict the fields.
  let hint: ConfirmedTx | undefined;
  let givenTxExplained = true;
  if (q.txHash !== undefined) {
    // Every operator is asked, even one that failed above: a single receipt is enough to expose wrong fields.
    const { kinds, confirmed } = await viewTransaction(all, rpcs, q.txHash, q);
    evidence.push({
      check: "given_transaction",
      result: confirmed?.tx.kind ?? (kinds.size > 0 ? `seen, not confirmed by two operators: ${[...kinds].join(", ")}` : "not available"),
      sources: confirmed?.sources ?? [],
    });
    if (kinds.has("unrelated")) throw new Undetermined(kinds.size > 1 ? "sources_disagree" : "transaction_does_not_match_fields", q.txHash);
    const carriesEvent = [...kinds].some((kind) => kind !== "reverted");
    // It consumed the nonce, yet the state reads say unused: settled a moment ago, or somebody is wrong.
    if (carriesEvent && !latest.used) throw new Undetermined("chain_reorganized", q.txHash);
    if (carriesEvent && confirmed === undefined) throw new Undetermined("transaction_not_confirmed", q.txHash);
    if (carriesEvent) hint = confirmed;
    // Unread, it may be the real payment behind mistyped fields. Only a confirmed reading rules that out.
    givenTxExplained = confirmed !== undefined;
  }
  const cannotSettle = (verdict: Verdict): Verdict => {
    if (!givenTxExplained) throw new Undetermined("given_transaction_unavailable", q.txHash);
    return verdict;
  };

  // 4. Nonce unused.
  if (!latest.used) {
    if (finalized.block.timestamp >= q.validBefore) return cannotSettle({ status: "cannot_settle", reason: "expired_unused_finalized" });
    if (latest.block.timestamp >= q.validBefore) throw new Undetermined("expiry_not_finalized");
    return {
      status: "can_still_settle",
      reason: latest.block.timestamp > q.validAfter ? "authorization_unused_and_valid" : "authorization_unused_not_yet_valid",
    };
  }

  // 5. Nonce consumed: only the transaction tells used from canceled.
  let confirmed = hint;
  if (confirmed === undefined) {
    const txHash = await findTransaction(rpcs, q,
      finalized.used ? { top: finalized.block } : { top: latest.block, afterBlock: finalized.block.number }, evidence);
    if (txHash === undefined) throw new Undetermined("nonce_consumed_event_not_found");
    confirmed = (await viewTransaction(rpcs, rpcs, txHash, q)).confirmed;
    if (confirmed === undefined) throw new Undetermined("transaction_not_confirmed", txHash);
  }
  const { tx, receipt } = confirmed;
  const txHash = receipt.transactionHash;

  // 6. The receipt's block must be the canonical one and fit the state readings.
  const isFinalized = receipt.blockNumber <= finalized.block.number;
  if (receipt.blockNumber > latest.block.number || isFinalized !== finalized.used) throw new Undetermined("chain_reorganized", txHash);
  const headers = await readAll(rpcs, (rpc) => rpc.block(receipt.blockNumber));
  if (headers.some((h) => h.value.hash !== receipt.blockHash)) throw new Undetermined("chain_reorganized", txHash);
  const header = agree(headers, blockKey);
  if (header.kind === "disagree") throw new Undetermined("sources_disagree", txHash);
  // Old headers may be pruned; two agreeing receipts below the finalized height suffice. Recent ones must be there.
  if (header.kind === "too_few" && !isFinalized) throw new Undetermined("transaction_not_confirmed", txHash);
  const block = {
    ...(headers.length > 0 ? blockRef(headers[0]!.value) : { number: receipt.blockNumber.toString(), hash: receipt.blockHash }),
    finalized: isFinalized,
  };
  const found = { txHash, block };

  switch (tx.kind) {
    case "canceled":
      evidence.push({ check: "transaction", result: "AuthorizationCanceled", sources: confirmed.sources });
      if (!isFinalized) throw new Undetermined("cancellation_not_finalized", txHash);
      return cannotSettle({ status: "cannot_settle", reason: "canceled_finalized", ...found });
    case "used": {
      evidence.push({ check: "transaction", result: `AuthorizationUsed, then USDC Transfer of ${tx.amount} from ${q.payer} to ${tx.to}`, sources: confirmed.sources });
      if (tx.to !== q.payTo || tx.amount !== q.amount) return { status: "mismatch", reason: "transfer_details_differ", ...found };
      const time = headers[0]?.value.timestamp;
      if (time !== undefined && (time <= q.validAfter || time >= q.validBefore)) return { status: "mismatch", reason: "validity_window_differs", ...found };
      return { status: "settled", reason: isFinalized ? "transfer_confirmed_finalized" : "transfer_confirmed_not_finalized", ...found };
    }
    default:
      throw new Undetermined("incoherent_evidence", txHash);
  }
}

export interface CheckOptions {
  readonly fetchFn: FetchLike;
  readonly signal?: AbortSignal | undefined;
  readonly deadlineMs?: number;
  readonly retryDelayMs?: number;
}

/** Throws PaymentInputError for an unusable request; every other failure is an `unknown` outcome. */
export async function checkPaymentOutcome(raw: unknown, options: CheckOptions): Promise<PaymentOutcome> {
  const q = parsePaymentInput(raw);
  const deadline = AbortSignal.timeout(options.deadlineMs ?? CALL_DEADLINE_MS);
  const signal = options.signal === undefined ? deadline : AbortSignal.any([deadline, options.signal]);
  const evidence: EvidenceItem[] = [];
  let verdict: Verdict;
  try {
    verdict = await decide(q, q.network.sources.map((s) => new RpcClient(s, options.fetchFn, signal, options.retryDelayMs)), evidence);
  } catch (error) {
    // Anything unforeseen is also "unknown": a bug here must not become advice to pay again.
    const known = error instanceof Undetermined ? error : new Undetermined("incoherent_evidence");
    verdict = { status: "unknown", reason: known.reason, ...(known.txHash === undefined ? {} : { txHash: known.txHash }) };
  }
  const { status, reason, ...found } = verdict;
  return { status, reason, nextStep: NEXT_STEP[reason], networkId: q.network.networkId, ...found, serviceDelivery: "not_checked", evidence };
}
