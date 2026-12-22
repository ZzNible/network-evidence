import { appendFileSync } from "node:fs";
import type { x402Client } from "@x402/fetch";

/** Writes the public fields of each payment before it is sent. The signature is never written. */
export function recordAuthorizations(client: x402Client, file: string) {
  client.onAfterPaymentCreation(async ({ paymentPayload, selectedRequirements }) => {
    const a = paymentPayload.payload.authorization as Record<string, string> | undefined;
    if (!a) return; // not EIP-3009
    const { from: payer, to: payTo, value: amount, nonce, validAfter, validBefore } = a;
    const { network: networkId, asset } = selectedRequirements;
    appendFileSync(file, JSON.stringify({ networkId, asset, payer, payTo, amount, nonce, validAfter, validBefore }) + "\n");
  });
}
