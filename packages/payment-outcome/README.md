# x402-payment-outcome

**Did my agent already pay, and can the old payment still go through?**

An x402 payment is interrupted: timeout, dropped connection, 5xx, or a new 402. The service may have
settled it anyway. If the agent signs again, it can pay twice. This MCP server gives the agent one
read-only tool, `check_payment_outcome`, that reads the answer from the chain.

It never asks for a wallet, a key or a signature, and it sends no transaction.

| `status` | Meaning | Sign a new payment? |
| --- | --- | --- |
| `settled` | Already paid. Gives the transaction, its block, and whether the block is finalized. | No |
| `can_still_settle` | Not executed yet, but still valid. | No: re-send the same one, or wait |
| `cannot_settle` | This authorization was never executed and never can be (expired or canceled, proven at a finalized block). | Only if no other authorization was signed for this purchase |
| `mismatch` | The nonce was used for another recipient or amount, or outside the given validity window. | No |
| `unknown` | RPC failure, operators disagree, or incomplete proof. | No |

Each answer also has `reason`, `evidence[]` and `nextStep`.

`cannot_settle` is about one authorization, not about your order: another authorization may have paid for the same
purchase. If you cannot tell, ask a human before signing again.

## Install

Needs Node.js 20.12 or later. **Not on npm yet.** Get `x402-payment-outcome-0.1.0.tgz` in one of two ways:

- somebody sent you the file: put it anywhere, for example your home folder;
- or build it from the GitHub branch:

  ```sh
  git clone --depth 1 -b feat/check-payment-outcome https://github.com/ZzNible/network-evidence.git
  cd network-evidence
  npm ci
  npm pack -w x402-payment-outcome     # writes x402-payment-outcome-0.1.0.tgz here
  ```

Then, from the folder that contains the `.tgz`:

**Claude Code**

```sh
claude mcp add -s user payment-outcome -- npx -y --package="$PWD/x402-payment-outcome-0.1.0.tgz" x402-payment-outcome
```

**Codex**

```sh
codex mcp add payment-outcome -- npx -y --package="$PWD/x402-payment-outcome-0.1.0.tgz" x402-payment-outcome
```

Restart the client. Keep the file where it is: the client reads it at each start.

## Get the fields: record them before paying

The tool needs the public fields of the authorization that was signed. After a crash or a timeout it is often too
late to recover them, so write them down first. With the official TypeScript client, the
`onAfterPaymentCreation` hook runs after signing and before sending (checked with `@x402/fetch` and `@x402/core` 2.35.0):

```ts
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
```

```ts
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";

const client = new x402Client().register("eip155:8453", new ExactEvmScheme(signer));
recordAuthorizations(client, "x402-payments.jsonl");
const fetchWithPayment = wrapFetchWithPayment(fetch, client);
```

Each line is a ready-made input for the tool. A retry signs a new authorization, so one purchase can have several
lines. If a line cannot be written, the payment is not sent. With another client, look for `payload.authorization` in
the payment it sends. If it hides that payload, this tool cannot help.

## Example

> My x402 call timed out. Before paying again, use check_payment_outcome on every line of x402-payments.jsonl that
> could be for this purchase.

This input is a real Base Sepolia payment:

```json
{
  "networkId": "eip155:84532",
  "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  "payer": "0x1f00d082a3ce5d3c29f06972aec5b4efcc8a9796",
  "payTo": "0xd33ed82ddd19052732d1c3231c88c37217605077",
  "amount": "10000",
  "nonce": "0xfad37daf099ca712462d14554de90a5d18328ef0c28fd3132ea7dc02f10022a7",
  "validAfter": "0",
  "validBefore": "1794493128"
}
```

Answer: `settled`, transaction `0x31cb03431986898346344aa3fa196b9924fbd30542f3a5e5f1bde57ff562b2b2`, finalized.

Add `txHash` if the service gave you one. It helps to find old payments and catches wrong fields: if that transaction
succeeded without this payer and nonce, or cannot be read, the tool never answers `cannot_settle`.

## Limits

- Only x402 `exact` with EIP-3009, in USDC, on Base mainnet and Base Sepolia. No Permit2, Solana or other token.
- **`settled` does not prove that the service was delivered.**
- **It knows neither the order nor the other authorizations.** It checks the one you give. It cannot tell that another
  one, signed by a retry or by another process, paid for the same purchase.
- **The answer is about the fields you give.** Without `txHash`, or with one that reverted, a wrong `nonce` or `payer`,
  or a `validBefore` that is too early, can wrongly give `cannot_settle`. Use recorded fields; never let the agent
  guess them.
- An expired payment stays `unknown` until its expiry is finalized, usually 15 to 25 minutes on Base.
- It trusts public RPC operators (Tenderly, Allnodes, Base, dRPC). Two must agree and none may contradict them;
  this is not a cryptographic proof, and two operators wrong in the same way would not be detected.
- These operators see the payer address and nonce you ask about. They limit traffic and delete old data, so very
  old payments can stay `unknown`.
- It checks after the fact; it does not prevent double payments by itself. For that, see
  [x402-once](https://github.com/mokshupadhyay/x402-once) or
  [x402 PR #4094](https://github.com/x402-foundation/x402/pull/4094).

Apache-2.0. Part of [Network Evidence](https://github.com/ZzNible/network-evidence).
