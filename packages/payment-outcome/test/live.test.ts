/** Real public RPCs, read only. Run with: npm run test:live -w x402-payment-outcome */
import { describe, expect, it } from "vitest";

import { checkPaymentOutcome } from "../src/check.js";

/** Public calldata of Base Sepolia transaction 0x31cb…b2b2 (transferWithAuthorization). */
const payment = {
  networkId: "eip155:84532",
  asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  payer: "0x1f00d082a3ce5d3c29f06972aec5b4efcc8a9796",
  payTo: "0xd33ed82ddd19052732d1c3231c88c37217605077",
  amount: "10000",
  nonce: "0xfad37daf099ca712462d14554de90a5d18328ef0c28fd3132ea7dc02f10022a7",
  validAfter: "0",
  validBefore: "1794493128",
};
const TX = "0x31cb03431986898346344aa3fa196b9924fbd30542f3a5e5f1bde57ff562b2b2";
const run = async (over = {}) => {
  const started = performance.now();
  const outcome = await checkPaymentOutcome({ ...payment, ...over }, { fetchFn: (url, init) => fetch(url, init) });
  console.log(`${Math.round(performance.now() - started)} ms ${JSON.stringify(outcome, null, 1)}`);
  return outcome;
};

describe.skipIf(process.env.NE_LIVE_TEST !== "1")("live Base Sepolia", () => {
  it("settled, with the transaction hash", async () => {
    expect(await run({ txHash: TX })).toMatchObject({ status: "settled", txHash: TX, block: { number: "57831719", finalized: true } });
  }, 60_000);
  it("settled, from the nonce alone", async () => {
    expect(await run()).toMatchObject({ status: "settled", txHash: TX });
  }, 60_000);
  it("mismatch when the amount differs", async () => {
    expect(await run({ amount: "10001", txHash: TX })).toMatchObject({ status: "mismatch" });
  }, 60_000);
  it("cannot_settle for a never-used nonce whose window is long past", async () => {
    expect(await run({ nonce: `0x${"01".repeat(32)}` })).toMatchObject({ status: "cannot_settle", reason: "expired_unused_finalized" });
  }, 60_000);
});
