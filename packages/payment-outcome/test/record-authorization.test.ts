/**
 * The README example against the real @x402/core, @x402/fetch and @x402/evm.
 * The signer is a stub that returns constant bytes: no key, no signature.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { recordAuthorizations } from "../examples/record-authorization.js";
import { checkPaymentOutcome } from "../src/check.js";
import { inputSchema } from "../src/input.js";
import { FakeChain, HEAD, PAYEE, PAYER, timeOf, transferLog, TX, usedLog } from "./fake-chain.js";

const FAKE_SIGNATURE = `0x${"ab".repeat(65)}` as const;
const requirements = {
  scheme: "exact", network: "eip155:84532", asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", amount: "10000",
  payTo: PAYEE, maxTimeoutSeconds: 300, extra: { name: "USDC", version: "2" },
};
const paymentRequired = { x402Version: 2, error: "", resource: { url: "https://seller.test/report", description: "", mimeType: "" }, accepts: [requirements] };
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64");

let dir: string;
let file: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "x402-record-")); file = join(dir, "payments.jsonl"); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A seller that asks for payment, then drops the connection once it has the paid request. */
function buyer(target: string) {
  const sent: { header: string; recordedBefore: string }[] = [];
  const client = new x402Client().register("eip155:84532", new ExactEvmScheme({ address: PAYER as `0x${string}`, signTypedData: async () => FAKE_SIGNATURE }));
  recordAuthorizations(client, target);
  const pay = wrapFetchWithPayment(async (input) => {
    const header = (input as Request).headers.get("PAYMENT-SIGNATURE");
    if (header === null) return new Response("{}", { status: 402, headers: { "PAYMENT-REQUIRED": encode(paymentRequired) } });
    sent.push({ header, recordedBefore: readFileSync(file, "utf8") });
    throw new TypeError("connection dropped");
  }, client);
  return { sent, pay };
}

describe("README example: record the authorization before sending", () => {
  it("the record is on disk before the paid request leaves, and is exactly the tool input", async () => {
    const { sent, pay } = buyer(file);
    await expect(pay("https://seller.test/report")).rejects.toThrow("connection dropped");
    expect(sent).toHaveLength(1);
    const { authorization, signature } = JSON.parse(Buffer.from(sent[0]!.header, "base64").toString()).payload;
    expect(signature).toBe(FAKE_SIGNATURE);

    const record = JSON.parse(sent[0]!.recordedBefore);
    expect(record).toEqual({
      networkId: "eip155:84532", asset: requirements.asset, payer: authorization.from, payTo: authorization.to, amount: authorization.value,
      nonce: authorization.nonce, validAfter: authorization.validAfter, validBefore: authorization.validBefore,
    });
    expect(Object.keys(record).sort()).toEqual(Object.keys(inputSchema.shape).filter((k) => k !== "txHash").sort());
    expect(readFileSync(file, "utf8")).not.toContain(FAKE_SIGNATURE.slice(2, 40));

    // And that record answers the question once the seller has settled anyway.
    const chain = new FakeChain({ block: HEAD - 10, logs: [usedLog(record.nonce), transferLog()] });
    const o = await checkPaymentOutcome({ ...record, validBefore: String(timeOf(HEAD) + 300) }, { fetchFn: chain.fetch, retryDelayMs: 0 });
    expect(o).toMatchObject({ status: "settled", txHash: TX });
  });
  it("records every new authorization when the caller retries", async () => {
    const { pay } = buyer(file);
    await pay("https://seller.test/report").catch(() => undefined);
    await pay("https://seller.test/report").catch(() => undefined);
    const nonces = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line).nonce);
    expect(new Set(nonces).size).toBe(2);
  });
  it("nothing is sent if the record cannot be written", async () => {
    const { sent, pay } = buyer(join(dir, "missing", "payments.jsonl"));
    await expect(pay("https://seller.test/report")).rejects.toThrow(/Failed to create payment payload/);
    expect(sent).toHaveLength(0);
  });
  it("the README shows this very code", () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    expect(read("../README.md")).toContain(read("../examples/record-authorization.ts").trim());
  });
});
