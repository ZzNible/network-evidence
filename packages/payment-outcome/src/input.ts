/** Strict input: the public fields of one EIP-3009 authorization. Never a signature or a key. */
import { normalizeEvmAddressStrict, parseAtomicAmount } from "@nec/adapter-x402";
import * as z from "zod";

import { NETWORK_IDS, NETWORKS } from "./config.js";
import type { NetworkConfig } from "./config.js";

const MAX_UINT256 = (1n << 256n) - 1n;

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "expected a 0x-prefixed 20-byte address");
const bytes32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/, "expected a 0x-prefixed 32-byte hex value");
const seconds = z.union([
  z.string().regex(/^[0-9]{1,78}$/, "expected unix seconds as decimal digits"),
  z.number().int().nonnegative(),
]);

export const inputSchema = z.strictObject(
  {
    networkId: z.enum(NETWORK_IDS).describe("eip155:8453 (Base mainnet) or eip155:84532 (Base Sepolia)."),
    asset: address.describe("USDC contract on that network. Any other token is refused."),
    payer: address.describe("authorization.from"),
    payTo: address.describe("authorization.to"),
    amount: z.string().regex(/^[0-9]{1,78}$/, "expected atomic units as decimal digits")
      .describe("authorization.value in atomic units (USDC has 6 decimals: 10000 = 0.01 USDC)."),
    nonce: bytes32.describe("authorization.nonce (public 32-byte value). Never a private key."),
    validAfter: seconds.describe("authorization.validAfter, unix seconds."),
    validBefore: seconds.describe("authorization.validBefore, unix seconds."),
    txHash: bytes32.optional().describe("Settlement transaction hash, if the service or facilitator gave one."),
  },
  {
    error: (issue) => issue.code === "unrecognized_keys"
      ? "unknown field refused: send only the listed authorization fields, never a signature, private key or full payment payload"
      : undefined,
  },
);

export type PaymentInput = z.input<typeof inputSchema>;

export interface PaymentQuery {
  readonly network: NetworkConfig;
  readonly asset: string;
  readonly payer: string;
  readonly payTo: string;
  readonly amount: string;
  readonly nonce: string;
  readonly validAfter: bigint;
  readonly validBefore: bigint;
  readonly txHash?: string;
}

/** The request itself is unusable. This is never a statement about the payment. */
export class PaymentInputError extends Error {
  override readonly name = "PaymentInputError";
}

export function parsePaymentInput(raw: unknown): PaymentQuery {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) {
    // Paths and messages only: a caller's value is never echoed back.
    throw new PaymentInputError(parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "));
  }
  const input = parsed.data;
  const network = NETWORKS[input.networkId];
  try {
    const asset = normalizeEvmAddressStrict(input.asset, "asset");
    if (asset !== network.usdc) {
      throw new PaymentInputError(`asset: only the official USDC contract on ${network.label} is supported (${network.usdc})`);
    }
    const validAfter = BigInt(input.validAfter);
    const validBefore = BigInt(input.validBefore);
    if (validAfter > MAX_UINT256 || validBefore > MAX_UINT256) throw new PaymentInputError("validAfter/validBefore: exceeds uint256");
    if (validBefore <= validAfter) throw new PaymentInputError("validBefore: must be greater than validAfter");
    const amount = parseAtomicAmount(input.amount);
    if (BigInt(amount) > MAX_UINT256) throw new PaymentInputError("amount: exceeds uint256");
    return {
      network, asset, amount, validAfter, validBefore,
      payer: normalizeEvmAddressStrict(input.payer, "payer"),
      payTo: normalizeEvmAddressStrict(input.payTo, "payTo"),
      nonce: input.nonce.toLowerCase(),
      ...(input.txHash === undefined ? {} : { txHash: input.txHash.toLowerCase() }),
    };
  } catch (error) {
    if (error instanceof PaymentInputError) throw error;
    throw new PaymentInputError(error instanceof Error ? error.message : "invalid input");
  }
}
