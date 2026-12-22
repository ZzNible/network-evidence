/**
 * The dangerous mistake is telling an agent to pay again. cannot_settle must
 * never come out of a failure, or of one operator lying, when the payment was
 * made or can still be made.
 */
import { describe, expect, it } from "vitest";

import { checkPaymentOutcome } from "../src/check.js";
import { canceledLog, FakeChain, FINALIZED, HEAD, header, input, SOURCE_IDS, timeOf, transferLog, TX, usedLog } from "./fake-chain.js";
import type { Answer, Fault, Tx } from "./fake-chain.js";

const ZERO = `0x${"0".repeat(64)}`;
const ONE = `0x${"0".repeat(63)}1`;
const FAILURES: Record<string, Fault> = {
  drop: () => "drop",
  http429: () => ({ http: 429 }),
  http500: () => ({ http: 500 }),
  rpcError: () => ({ error: { code: -32000, message: "internal" } }),
  html: () => ({ body: "<html>blocked</html>" }),
  truncated: () => ({ body: '{"jsonrpc":"2.0","id":1,"resu' }),
  wrongId: () => ({ body: `{"jsonrpc":"2.0","id":999999,"result":"${ZERO}"}` }),
  nullResult: () => ({ result: null }),
  emptyHex: () => ({ result: "0x" }),
  emptyList: () => ({ result: [] }),
};
/** Well-formed but false answers; only ever given by one operator at a time. */
const LIES: Record<string, Fault> = {
  unused: (m, _, n) => (m === "eth_call" ? { result: ZERO } : n),
  used: (m, _, n) => (m === "eth_call" ? { result: ONE } : n),
  farFuture: (m, p, n) => (m === "eth_getBlockByNumber" && "result" in (n as object) && (n as { result: unknown }).result !== null
    ? { result: header(p[0] === "latest" ? HEAD : p[0] === "finalized" ? FINALIZED : Number(p[0]), 0, timeOf(HEAD) + 1_000_000) } : n),
  headIsFinal: (m, p, n) => (m === "eth_getBlockByNumber" && p[0] === "finalized" ? { result: header(HEAD) } : n),
  wrongChain: (m, _, n) => (m === "eth_chainId" ? { result: "0x1" } : n),
  noReceipt: (m, _, n) => (m === "eth_getTransactionReceipt" ? { result: null } : n),
  fakeRevert: (m, _, n) => {
    const receipt = "result" in (n as object) ? (n as { result: object | null }).result : null;
    return m === "eth_getTransactionReceipt" && receipt !== null ? { result: { ...receipt, status: "0x0", logs: [] } } : n;
  },
  noLogs: (m, _, n) => (m === "eth_getLogs" ? { result: [] } : n),
  fakeCancel: (m, _, n) => {
    if (m !== "eth_getTransactionReceipt" && m !== "eth_getLogs") return n;
    const text = JSON.stringify(n).replaceAll(usedLog().topics[0]!, canceledLog().topics[0]!);
    return JSON.parse(text) as Answer;
  },
};

const pay = [usedLog(), transferLog()];
const live = { validAfter: String(timeOf(HEAD - 1_000)), validBefore: String(timeOf(HEAD) + 300) };
const justExpired = { validAfter: String(timeOf(HEAD - 5_000)), validBefore: String(timeOf(HEAD - 100)) };
/** Truths for which a new signature could pay twice. */
const UNSAFE: Record<string, { tx?: Tx; over: Record<string, string> }> = {
  "paid, finalized": { tx: { block: 982_500, logs: pay }, over: {} },
  "paid, finalized, txHash given": { tx: { block: 982_500, logs: pay }, over: { txHash: TX } },
  "paid, wrong nonce given with the real txHash": { tx: { block: 982_500, logs: pay }, over: { nonce: `0x${"5f".repeat(32)}`, txHash: TX } },
  "paid, recent": { tx: { block: HEAD - 10, logs: pay }, over: live },
  "paid just before expiry": { tx: { block: HEAD - 200, logs: pay }, over: justExpired },
  "paid to somebody else": { tx: { block: 982_500, logs: [usedLog(), transferLog(`0x${"d4".repeat(20)}`)] }, over: {} },
  "still valid": { over: live },
  "expired, not finalized": { over: justExpired },
  "canceled, not finalized": { tx: { block: HEAD - 10, logs: [canceledLog()] }, over: live },
};

const run = (chain: FakeChain, over: Record<string, string>) => checkPaymentOutcome(input(over), { fetchFn: chain.fetch, retryDelayMs: 0 });

/** Small seeded generator: failures reproduce from the seed. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

describe("cannot_settle never comes from a failure or an incoherent answer", () => {
  const methods = ["eth_chainId", "eth_getBlockByNumber", "eth_call", "eth_getTransactionReceipt", "eth_getLogs"];
  it.each(Object.keys(UNSAFE))("%s: each failure, on each method, on one, two or all operators", async (name) => {
    const { tx, over } = UNSAFE[name]!;
    for (const [kind, fail] of Object.entries(FAILURES)) for (const method of methods) for (const hit of [1, 2, 3]) {
      const chain = new FakeChain(tx);
      for (const id of SOURCE_IDS.slice(0, hit)) chain.faults[id] = (m, p, n) => (m === method ? fail(m, p, n) : n);
      const o = await run(chain, over);
      expect(o.status, `${kind} ${method} x${hit}`).not.toBe("cannot_settle");
      expect(o.nextStep).toMatch(/do not (sign a new payment|pay again)/i);
      expect(o.nextStep).not.toMatch(/before signing again/i);
    }
  });

  it("random mixes: one lying operator, the others failing at random (seeded)", async () => {
    const seen: Record<string, number> = {};
    for (let seed = 1; seed <= 4_000; seed++) {
      const rnd = random(seed);
      const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!;
      const name = pick(Object.keys(UNSAFE));
      const { tx, over } = UNSAFE[name]!;
      const chain = new FakeChain(tx);
      const liar = pick(SOURCE_IDS);
      const lies = [pick(Object.values(LIES)), pick(Object.values(LIES))];
      const rate = pick([0, 0.05, 0.2, 0.5]);
      for (const id of SOURCE_IDS) chain.faults[id] = (m, p, n) => {
        if (rnd() < rate) return pick(Object.values(FAILURES))(m, p, n);
        return id === liar ? lies.reduce<Answer>((a, lie) => lie(m, p, a), n) : n;
      };
      const o = await run(chain, over);
      seen[o.status] = (seen[o.status] ?? 0) + 1;
      expect(o.status, `seed ${seed} (${name})`).not.toBe("cannot_settle");
    }
    // The run must have reached real conclusions, not only unknown.
    expect(seen.settled).toBeGreaterThan(100);
    expect(seen.can_still_settle).toBeGreaterThan(20);
    expect(seen.unknown).toBeGreaterThan(100);
  }, 60_000);

  it("control: cannot_settle is reachable, and one failing operator does not block it", async () => {
    const chain = new FakeChain();
    expect((await run(chain, {})).status).toBe("cannot_settle");
    chain.faults[SOURCE_IDS[0]!] = () => "drop";
    expect((await run(chain, {})).status).toBe("cannot_settle");
  });

  it("expired and unused, but one operator disagrees on anything that matters: unknown", async () => {
    for (const lie of ["used", "farFuture"] as const) {
      const chain = new FakeChain();
      chain.faults[SOURCE_IDS[1]!] = LIES[lie]!;
      expect((await run(chain, {})).status, lie).toBe("unknown");
    }
  });
});
