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
| `cannot_settle` | Never executed and never can be (expired or canceled, proven at a finalized block). | You can |
| `mismatch` | The nonce was used for another recipient or amount, or outside the given validity window. | No |
| `unknown` | RPC failure, operators disagree, or incomplete proof. | No |

Each answer also has `reason`, `evidence[]` and `nextStep`.

## Install

Needs Node.js 20.12 or later. **Not on npm yet**: build the package file from this repository.

```sh
npm ci
npm pack -w x402-payment-outcome     # writes x402-payment-outcome-0.1.0.tgz
```

**Claude Code**

```sh
claude mcp add payment-outcome -- npx -y --package=/absolute/path/x402-payment-outcome-0.1.0.tgz x402-payment-outcome
```

**Codex** (`~/.codex/config.toml`)

```toml
[mcp_servers.payment-outcome]
command = "npx"
args = ["-y", "--package=/absolute/path/x402-payment-outcome-0.1.0.tgz", "x402-payment-outcome"]
```

## Example

> My x402 call timed out. Before paying again, use check_payment_outcome with the authorization you signed.

The fields come from `payload.authorization` of the payment that was sent. This one is a real Base Sepolia payment:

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
Add `txHash` if the service gave you one: it makes old payments easier to find.

## Limits

- Only x402 `exact` with EIP-3009, in USDC, on Base mainnet and Base Sepolia. No Permit2, Solana or other token.
- **`settled` does not prove that the service was delivered.**
- **The answer is about the fields you give.** A wrong `nonce`, `payer` or `validBefore` describes another payment,
  and can wrongly give `cannot_settle`. Copy them from the signed payment; do not let the agent guess them.
- An expired payment stays `unknown` until its expiry is finalized, usually 15 to 25 minutes on Base.
- It trusts public RPC operators (Tenderly, Allnodes, Base, dRPC). Two must agree and none may contradict them;
  this is not a cryptographic proof, and two operators wrong in the same way would not be detected.
- These operators see the payer address and nonce you ask about. They limit traffic and delete old data, so very
  old payments can stay `unknown`.
- It checks after the fact; it does not prevent double payments by itself. For that, see
  [x402-once](https://github.com/mokshupadhyay/x402-once) or
  [x402 PR #4094](https://github.com/x402-foundation/x402/pull/4094).

Apache-2.0. Part of [Network Evidence](https://github.com/ZzNible/network-evidence).
