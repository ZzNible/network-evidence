import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";

import { checkPaymentOutcome } from "./check.js";
import { inputSchema, PaymentInputError } from "./input.js";
import type { FetchLike } from "./rpc.js";

export const SERVER_NAME = "x402-payment-outcome";
export const SERVER_VERSION = "0.1.0";
export const TOOL_NAME = "check_payment_outcome";

const DESCRIPTION = [
  "Call this BEFORE signing again when an x402 payment was interrupted (timeout, dropped connection, 5xx, new 402).",
  "Says whether that payment was executed on chain and whether it still can be.",
  "Scope: x402 exact scheme, EIP-3009, USDC, Base mainnet and Base Sepolia.",
  "Copy every field exactly from the payment you signed (payload.authorization): a wrong nonce, payer or validBefore gives an answer about a different payment.",
  "status: settled = already paid; can_still_settle = the old payment can still be executed; cannot_settle = this authorization never can; mismatch = the nonce was used with other details; unknown = not established.",
  "Do not sign again on any status other than cannot_settle.",
  "cannot_settle is about this one authorization, not the purchase: before signing again, check that no other authorization was signed for the same purchase. If you cannot tell, ask a human.",
  "settled never proves the service was delivered.",
  "Read only. Never send a signature or a private key.",
].join(" ");

const block = z.object({ number: z.string(), hash: z.string(), timestamp: z.string().optional() });
const outputSchema = z.object({
  status: z.enum(["settled", "can_still_settle", "cannot_settle", "mismatch", "unknown"]),
  reason: z.string(),
  nextStep: z.string(),
  networkId: z.string(),
  txHash: z.string().optional(),
  block: block.extend({ finalized: z.boolean() }).optional(),
  serviceDelivery: z.literal("not_checked"),
  evidence: z.array(z.object({ check: z.string(), result: z.string(), sources: z.array(z.string()), block: block.optional() })),
});

export function createServer(fetchFn: FetchLike): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, {
    instructions: "After an interrupted x402 payment, call check_payment_outcome before signing anything new. Do not sign again on any status other than cannot_settle. Even then, first check that no other authorization was signed for the same purchase; if you cannot tell, ask a human.",
  });
  server.registerTool(TOOL_NAME, {
    title: "Check the outcome of an interrupted x402 payment",
    description: DESCRIPTION,
    inputSchema,
    outputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (args, ctx) => {
    try {
      const outcome = await checkPaymentOutcome(args, { fetchFn, signal: ctx?.mcpReq?.signal });
      return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: { ...outcome } };
    } catch (error) {
      const message = error instanceof PaymentInputError ? error.message : "internal error; the payment was not checked";
      return { content: [{ type: "text", text: `Invalid request, nothing was checked. Do not sign a new payment on this basis. ${message}` }], isError: true };
    }
  });
  return server;
}
