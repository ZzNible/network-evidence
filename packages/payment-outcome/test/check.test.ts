import { keccak256Hex, utf8Bytes } from "@nec/adapter-x402";
import { describe, expect, it, vi } from "vitest";

import { AUTHORIZATION_CANCELED_TOPIC, AUTHORIZATION_USED_TOPIC, checkPaymentOutcome } from "../src/check.js";
import { NETWORKS } from "../src/config.js";
import { AUTHORIZATION_STATE_SELECTOR } from "../src/rpc.js";
import {
  AMOUNT, canceledLog, FakeChain, FINALIZED, HEAD, hashOf, header, input, NONCE, OTHER, PAYEE, PAYER, SOURCE_IDS, timeOf, transferLog, TX, usedLog,
} from "./fake-chain.js";
import type { Fault, Tx } from "./fake-chain.js";

const [A, B, C] = SOURCE_IDS as [string, string, string];
const check = (chain: FakeChain, over = {}, options = {}) =>
  checkPaymentOutcome(input(over), { fetchFn: chain.fetch, retryDelayMs: 0, ...options });
const paid = (block: number, logs = [usedLog(), transferLog()]): Tx => ({ block, logs });
const live = { validAfter: String(timeOf(HEAD - 1_000)), validBefore: String(timeOf(HEAD) + 300) };
const recent = { validAfter: String(timeOf(FINALIZED)), validBefore: String(timeOf(HEAD) + 300) };
const searchOf = (o: { evidence: readonly { check: string; result: string }[] }) => o.evidence.filter((e) => e.check === "event_search").map((e) => e.result).join();
const never: Fault = () => "drop";

describe("pinned constants", () => {
  it("match keccak256 of the EIP-3009 signatures", () => {
    const k = (s: string) => `0x${keccak256Hex(utf8Bytes(s))}`;
    expect(AUTHORIZATION_USED_TOPIC).toBe(k("AuthorizationUsed(address,bytes32)"));
    expect(AUTHORIZATION_CANCELED_TOPIC).toBe(k("AuthorizationCanceled(address,bytes32)"));
    expect(AUTHORIZATION_STATE_SELECTOR).toBe(k("authorizationState(address,bytes32)").slice(0, 10));
  });
  it("every network has at least two distinct operators over https", () => {
    for (const net of Object.values(NETWORKS)) {
      expect(new Set(net.sources.map((s) => s.operator)).size).toBe(net.sources.length);
      expect(net.sources.length).toBeGreaterThanOrEqual(2);
      expect(net.sources.every((s) => new URL(s.url).protocol === "https:" && new URL(s.url).href === s.url)).toBe(true);
    }
  });
});

describe("settled", () => {
  it("finalized, found from the nonce alone", async () => {
    const o = await check(new FakeChain(paid(982_500)));
    expect(o).toMatchObject({ status: "settled", reason: "transfer_confirmed_finalized", txHash: TX, serviceDelivery: "not_checked" });
    expect(o.block).toEqual({ number: "982500", hash: hashOf(982_500), timestamp: String(timeOf(982_500)), finalized: true });
    expect(o.nextStep).toMatch(/does not prove the service was delivered/);
  });
  it("not finalized yet is still paid, and says so", async () => {
    const o = await check(new FakeChain(paid(HEAD - 10)), live);
    expect(o).toMatchObject({ status: "settled", reason: "transfer_confirmed_not_finalized", block: { finalized: false } });
  });
  it("a given txHash avoids the event search", async () => {
    const chain = new FakeChain(paid(982_500));
    expect(await check(chain, { txHash: TX })).toMatchObject({ status: "settled", txHash: TX });
    expect(chain.calls.some((c) => c.method === "eth_getLogs")).toBe(false);
  });
  it("a wrong txHash is only a hint: the real payment is still found", async () => {
    expect(await check(new FakeChain(paid(982_500)), { txHash: `0x${"99".repeat(32)}` })).toMatchObject({ status: "settled", txHash: TX });
  });
  it("two operators suffice when a third has pruned the receipt and header", async () => {
    const chain = new FakeChain(paid(982_500));
    chain.views[B]!.prunedBelow = 990_000;
    expect(await check(chain)).toMatchObject({ status: "settled" });
  });
  it("in a batch, binds the Transfer to this authorization, not to a look-alike", async () => {
    const otherNonce = `0x${"77".repeat(32)}`;
    const batch = [usedLog(otherNonce), transferLog(), usedLog(), transferLog(OTHER, "1")];
    expect(await check(new FakeChain(paid(982_500, batch)))).toMatchObject({ status: "mismatch" });
    const good = [usedLog(otherNonce), transferLog(OTHER, "1"), usedLog(), transferLog(), usedLog(`0x${"78".repeat(32)}`), transferLog(OTHER, "2")];
    expect(await check(new FakeChain(paid(982_500, good)))).toMatchObject({ status: "settled" });
  });
});

describe("can_still_settle", () => {
  it("unused and not expired", async () => {
    const o = await check(new FakeChain(), live);
    expect(o).toMatchObject({ status: "can_still_settle", reason: "authorization_unused_and_valid" });
    expect(o.nextStep).toMatch(/^Do not sign a new payment/);
  });
  it("not valid yet", async () => {
    expect(await check(new FakeChain(), { validAfter: String(timeOf(HEAD) + 100), validBefore: String(timeOf(HEAD) + 900) }))
      .toMatchObject({ status: "can_still_settle", reason: "authorization_unused_not_yet_valid" });
  });
  it("a reverted settlement transaction leaves the authorization usable", async () => {
    const o = await check(new FakeChain({ block: HEAD - 10, logs: [], reverted: true }), { ...live, txHash: TX });
    expect(o).toMatchObject({ status: "can_still_settle" });
    expect(o.evidence).toContainEqual(expect.objectContaining({ check: "given_transaction", result: "reverted" }));
  });
});

describe("cannot_settle", () => {
  it.each([
    ["expired", undefined],
    ["canceled", paid(982_500, [canceledLog()])],
  ])("is about one authorization, not the purchase (%s)", async (_, tx) => {
    const o = await check(new FakeChain(tx));
    expect(o.status).toBe("cannot_settle");
    expect(o.nextStep).toMatch(/^This authorization .*Before signing again, check that no other authorization was signed for the same purchase\. If you cannot tell, ask a human\.$/);
  });
  it("unused and a finalized block reached validBefore; boundary is exact", async () => {
    const at = timeOf(FINALIZED);
    expect(await check(new FakeChain(), { validBefore: String(at) })).toMatchObject({ status: "cannot_settle", reason: "expired_unused_finalized" });
    expect(await check(new FakeChain(), { validBefore: String(at + 1) })).toMatchObject({ status: "unknown", reason: "expiry_not_finalized" });
  });
  it("canceled in a finalized block, although authorizationState is true", async () => {
    const o = await check(new FakeChain(paid(982_500, [canceledLog()])));
    expect(o).toMatchObject({ status: "cannot_settle", reason: "canceled_finalized", txHash: TX, block: { finalized: true } });
  });
  it("canceled but not finalized is unknown", async () => {
    expect(await check(new FakeChain(paid(HEAD - 10, [canceledLog()])), live)).toMatchObject({ status: "unknown", reason: "cancellation_not_finalized" });
  });
});

describe("mismatch", () => {
  it.each([
    ["recipient", [usedLog(), transferLog(OTHER)]],
    ["amount", [usedLog(), transferLog(PAYEE, "9999")]],
  ])("nonce used with another %s", async (_, logs) => {
    expect(await check(new FakeChain(paid(982_500, logs)))).toMatchObject({ status: "mismatch", reason: "transfer_details_differ", txHash: TX });
  });
  it("nonce used outside the stated validity window", async () => {
    expect(await check(new FakeChain(paid(988_000)), { txHash: TX })).toMatchObject({ status: "mismatch", reason: "validity_window_differs" });
  });
});

describe("unknown", () => {
  it("fewer than two operators answer", async () => {
    const chain = new FakeChain();
    chain.faults[A] = never; chain.faults[B] = never;
    expect(await check(chain)).toMatchObject({ status: "unknown", reason: "sources_unavailable" });
  });
  it("one operator contradicts two others about the nonce", async () => {
    const chain = new FakeChain();
    chain.views[C]!.tx = paid(982_500);
    expect(await check(chain)).toMatchObject({ status: "unknown", reason: "sources_disagree" });
  });
  it("a dissent is remembered even if that operator fails right after", async () => {
    const chain = new FakeChain();
    chain.views[C]!.tx = paid(982_500);
    chain.faults[C] = (method, params, normal) => (method === "eth_call" && params[1].blockHash === hashOf(HEAD) ? "drop" : normal);
    expect(await check(chain)).toMatchObject({ status: "unknown", reason: "sources_disagree" });
  });
  it.each([
    ["used but the Transfer is missing", [usedLog()]],
    ["used but followed by something else", [usedLog(), transferLog(PAYEE, AMOUNT, PAYER, OTHER)]],
    ["used but paid by somebody else", [usedLog(), transferLog(PAYEE, AMOUNT, OTHER)]],
    ["used and canceled together", [usedLog(), transferLog(), canceledLog()]],
  ])("%s", async (_, logs) => {
    expect(await check(new FakeChain(paid(982_500, logs)))).toMatchObject({ status: "unknown", reason: "incoherent_evidence" });
  });
  it("only one operator has the receipt", async () => {
    const chain = new FakeChain(paid(982_500));
    chain.views[B]!.prunedBelow = chain.views[C]!.prunedBelow = 990_000;
    expect(await check(chain)).toMatchObject({ status: "unknown", reason: "transaction_not_confirmed", txHash: TX });
  });
  it("operators on another chain are not counted", async () => {
    const chain = new FakeChain();
    chain.views[A]!.chainId = chain.views[B]!.chainId = 8453;
    expect(await check(chain)).toMatchObject({ status: "unknown", reason: "sources_unavailable" });
  });
  it("a given transaction that consumed the nonce beats state reads that say unused", async () => {
    const chain = new FakeChain(paid(982_500));
    for (const id of SOURCE_IDS) chain.faults[id] = (m, _, normal) => (m === "eth_call" ? { result: `0x${"0".repeat(64)}` } : normal);
    expect(await check(chain, { txHash: TX })).toMatchObject({ status: "unknown", reason: "chain_reorganized", txHash: TX });
  });
  it("the whole call has a deadline even if every operator hangs", async () => {
    const chain = new FakeChain();
    for (const id of SOURCE_IDS) chain.faults[id] = () => "hang";
    expect(await check(chain, {}, { deadlineMs: 50 })).toMatchObject({ status: "unknown", reason: "sources_unavailable" });
  });
});

describe("a given transaction that does not carry this payer and nonce", () => {
  const wrongNonce = { nonce: `0x${"5f".repeat(32)}`, txHash: TX };
  const wrongFields = { status: "unknown", reason: "transaction_does_not_match_fields", txHash: TX };

  it("wrong nonce, expired authorization, txHash of the real payment: unknown, not cannot_settle", async () => {
    const o = await check(new FakeChain(paid(982_500)), wrongNonce);
    expect(o).toMatchObject(wrongFields);
    expect(o.nextStep).toMatch(/^Do not sign a new payment\. The fields do not match this transaction: copy them again from the payment that was signed/);
  });
  it("wrong payer: same", async () => {
    expect(await check(new FakeChain(paid(982_500)), { payer: OTHER, txHash: TX })).toMatchObject(wrongFields);
  });
  it("one operator having the receipt is enough", async () => {
    const chain = new FakeChain(paid(982_500));
    chain.views[A]!.prunedBelow = chain.views[B]!.prunedBelow = 990_000;
    expect(await check(chain, wrongNonce)).toMatchObject(wrongFields);
  });
  it("even an operator that is otherwise unusable", async () => {
    const chain = new FakeChain(paid(982_500));
    chain.views[A]!.prunedBelow = chain.views[B]!.prunedBelow = 990_000;
    chain.faults[C] = (m, p, normal) => (p[0] === "finalized" ? "drop" : normal);
    expect(await check(chain, wrongNonce)).toMatchObject(wrongFields);
  });
  it.each([["null", { result: null }], ["errors", "drop" as const]])("no operator can show the given transaction (%s): not cannot_settle either", async (_, answer) => {
    const chain = new FakeChain(paid(982_500));
    for (const id of SOURCE_IDS) chain.faults[id] = (m, _p, normal) => (m === "eth_getTransactionReceipt" ? answer : normal);
    expect(await check(chain, wrongNonce)).toMatchObject({ status: "unknown", reason: "given_transaction_unavailable" });
  });
  it("also when the nonce given is one that was canceled", async () => {
    const o = await check(new FakeChain(paid(982_500, [canceledLog()])), { txHash: `0x${"99".repeat(32)}` });
    expect(o).toMatchObject({ status: "unknown", reason: "given_transaction_unavailable" });
  });
  it("operators that contradict each other about the given transaction: sources_disagree", async () => {
    const chain = new FakeChain(paid(982_500));
    chain.views[B]!.tx = paid(982_500, [transferLog()]);
    chain.faults[B] = (m, p, normal) => (p[0] === "finalized" ? "drop" : normal);
    expect(await check(chain, { txHash: TX })).toMatchObject({ status: "unknown", reason: "sources_disagree" });
  });
  it("only one operator says it reverted: not established, so not cannot_settle", async () => {
    const chain = new FakeChain({ block: 982_500, logs: [], reverted: true });
    chain.views[A]!.prunedBelow = chain.views[B]!.prunedBelow = 990_000;
    expect(await check(chain, { txHash: TX })).toMatchObject({ status: "unknown", reason: "given_transaction_unavailable" });
  });
  it("only one operator shows the event: reported as not confirmed, without a log search", async () => {
    const chain = new FakeChain(paid(982_500));
    chain.views[A]!.prunedBelow = chain.views[B]!.prunedBelow = 990_000;
    expect(await check(chain, { txHash: TX })).toMatchObject({ status: "unknown", reason: "transaction_not_confirmed", txHash: TX });
    expect(chain.calls.some((c) => c.method === "eth_getLogs")).toBe(false);
  });
  it("a reverted transaction keeps the state-based answer", async () => {
    const reverted: Tx = { block: 982_500, logs: [], reverted: true };
    expect(await check(new FakeChain(reverted), { txHash: TX })).toMatchObject({ status: "cannot_settle", reason: "expired_unused_finalized" });
  });
});

describe("log search limits", () => {
  it("shrinks refused ranges and still finds the event", async () => {
    const chain = new FakeChain(paid(982_500), { maxRange: 90 });
    expect(await check(chain, { validBefore: String(timeOf(983_000)) })).toMatchObject({ status: "settled" });
    const spans = chain.calls.filter((c) => c.method === "eth_getLogs").map((c) => Number(c.params[0].toBlock) - Number(c.params[0].fromBlock) + 1);
    expect(spans[0]).toBeGreaterThan(90);
    expect(spans.at(-1)).toBeLessThanOrEqual(90);
  });
  it("an incomplete search is unknown, never absence", async () => {
    const chain = new FakeChain(paid(982_500));
    for (const id of SOURCE_IDS) chain.faults[id] = (m, _, normal) => (m === "eth_getLogs" ? { http: 429 } : normal);
    const o = await check(chain);
    expect(o).toMatchObject({ status: "unknown", reason: "nonce_consumed_event_not_found" });
    expect(searchOf(o)).toMatch(/search incomplete/);
    expect(o.nextStep).toMatch(/may already have paid/);
  });
  it("a complete-looking empty search (pruned logs) is unknown too", async () => {
    const chain = new FakeChain(paid(982_500));
    for (const id of SOURCE_IDS) chain.faults[id] = (m, _, normal) => (m === "eth_getLogs" ? { result: [] } : normal);
    const o = await check(chain);
    expect(o).toMatchObject({ status: "unknown", reason: "nonce_consumed_event_not_found" });
    expect(searchOf(o)).toMatch(/not proof of absence/);
  });
  it("an unbounded validity window is searched within a budget and reported incomplete", async () => {
    const chain = new FakeChain(paid(5_000));
    const o = await check(chain, { validAfter: "0" });
    expect(o).toMatchObject({ status: "unknown", reason: "nonce_consumed_event_not_found" });
    expect(searchOf(o)).toBe("search incomplete");
    expect(chain.calls.filter((c) => c.source === A && c.method === "eth_getLogs")).toHaveLength(40);
  });
});

describe("same block, chain time, finality", () => {
  it("reads state at the hash of the very block whose timestamp is used", async () => {
    const chain = new FakeChain();
    const o = await check(chain);
    const asked = new Set(chain.calls.filter((c) => c.method === "eth_call").map((c) => JSON.stringify(c.params[1])));
    expect(asked).toEqual(new Set([FINALIZED, HEAD].map((n) => JSON.stringify({ blockHash: hashOf(n), requireCanonical: true }))));
    expect(o.evidence.find((e) => e.check === "authorization_state_finalized")?.block).toMatchObject({ hash: hashOf(FINALIZED), timestamp: String(timeOf(FINALIZED)) });
  });
  it.each(["1990-01-01T00:00:00Z", "2090-01-01T00:00:00Z"])("ignores the local clock (%s)", async (now) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
    try {
      expect(await check(new FakeChain(), live)).toMatchObject({ status: "can_still_settle" });
      expect(await check(new FakeChain())).toMatchObject({ status: "cannot_settle" });
    } finally { vi.useRealTimers(); }
  });
  it("one stale operator does not block a conclusion that two others support", async () => {
    const chain = new FakeChain();
    chain.views[C]!.finalized = 450_000;
    expect(await check(chain)).toMatchObject({ status: "cannot_settle" });
    chain.views[C]!.head = 460_000;
    expect(await check(chain)).toMatchObject({ status: "cannot_settle" });
  });
  it("finality claimed by a single operator is not enough", async () => {
    const chain = new FakeChain();
    chain.views[B]!.finalized = chain.views[C]!.finalized = 984_000;
    expect(await check(chain)).toMatchObject({ status: "unknown", reason: "expiry_not_finalized" });
  });
});

describe("reorganizations", () => {
  it("operators on different branches at the head", async () => {
    const chain = new FakeChain(undefined);
    chain.views[B]!.forkFrom = HEAD - 5;
    expect(await check(chain, live)).toMatchObject({ status: "unknown", reason: "sources_disagree" });
  });
  it("a settlement seen on one branch only", async () => {
    const chain = new FakeChain(paid(HEAD - 3));
    chain.views[B]!.forkFrom = HEAD - 5; chain.views[B]!.tx = undefined;
    expect(await check(chain, live)).toMatchObject({ status: "unknown" });
  });
  it("the settlement block is orphaned between the state read and the receipt check", async () => {
    const chain = new FakeChain(paid(HEAD - 3));
    for (const id of SOURCE_IDS) chain.faults[id] = (m, p, normal) =>
      (m === "eth_getBlockByNumber" && Number(p[0]) === HEAD - 3 ? { result: header(HEAD - 3, 1) } : normal);
    expect(await check(chain, recent)).toMatchObject({ status: "unknown", reason: "chain_reorganized", txHash: TX });
  });
  it("the head block is orphaned before its state is read", async () => {
    const chain = new FakeChain();
    for (const id of SOURCE_IDS) chain.faults[id] = (m, p, normal) =>
      (m === "eth_call" && p[1].blockHash === hashOf(HEAD) ? { error: { code: -32000, message: "hash is not currently canonical" } } : normal);
    expect(await check(chain)).toMatchObject({ status: "unknown", reason: "sources_unavailable" });
  });
  it("a nonce that goes back from used to unused is not trusted", async () => {
    const chain = new FakeChain(paid(982_500));
    for (const id of SOURCE_IDS) chain.faults[id] = (m, p, normal) =>
      (m === "eth_call" && p[1].blockHash === hashOf(HEAD) ? { result: `0x${"0".repeat(64)}` } : normal);
    expect(await check(chain)).toMatchObject({ status: "unknown", reason: "incoherent_evidence" });
  });
});

it("asks the fixed USDC contract about exactly this payer and nonce", async () => {
  const chain = new FakeChain();
  await check(chain);
  expect(chain.calls.find((c) => c.method === "eth_call")!.params[0]).toEqual({
    to: NETWORKS["eip155:84532"].usdc, data: `0xe94a0102${PAYER.slice(2).padStart(64, "0")}${NONCE.slice(2)}`,
  });
});
