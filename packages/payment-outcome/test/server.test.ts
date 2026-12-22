import { readdirSync, readFileSync } from "node:fs";

import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";

import { parsePaymentInput } from "../src/input.js";
import { createServer, TOOL_NAME } from "../src/server.js";
import { FakeChain, input, TX } from "./fake-chain.js";

async function connect(chain: FakeChain) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(chain.fetch).connect(b);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(a);
  return client;
}
const SECRET = `0x${"ab".repeat(65)}`;

describe("MCP tool", () => {
  it("is the only tool, read only, with a closed input schema", async () => {
    const { tools } = await (await connect(new FakeChain())).listTools();
    expect(tools.map((t) => t.name)).toEqual([TOOL_NAME]);
    expect(tools[0]!.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(tools[0]!.inputSchema).toMatchObject({ additionalProperties: false });
  });
  it("no text an agent or a user reads presents cannot_settle as permission to pay again", async () => {
    const client = await connect(new FakeChain());
    const { tools } = await client.listTools();
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    for (const text of [tools[0]!.description!, client.getInstructions()!, readme]) {
      expect(text).toMatch(/no other authorization was signed for (the same|this) purchase/);
      expect(text).toMatch(/ask a human/);
      expect(text).not.toMatch(/you can sign|sign one new|allows a new signature|sign again only if|\| You can \|/i);
    }
  });
  it("returns the outcome as structured content", async () => {
    const client = await connect(new FakeChain());
    const result = await client.callTool({ name: TOOL_NAME, arguments: { ...input() } });
    expect(result.structuredContent).toMatchObject({ status: "cannot_settle", serviceDelivery: "not_checked" });
  });
  it.each(["signature", "privateKey", "payload", "rpcUrl"])("refuses %s without echoing it or reading the chain", async (field) => {
    const chain = new FakeChain();
    const client = await connect(chain);
    const text = await client.callTool({ name: TOOL_NAME, arguments: { ...input(), [field]: SECRET } })
      .then((r) => { expect(r.isError).toBe(true); return JSON.stringify(r); }, (e: Error) => e.message);
    expect(text).toMatch(/never a signature/);
    expect(text).not.toContain(SECRET);
    expect(chain.calls).toHaveLength(0);
  });
});

describe("input", () => {
  it.each([
    ["a signature in place of the nonce", { nonce: SECRET }],
    ["another token", { asset: `0x${"11".repeat(20)}` }],
    ["mainnet USDC on Base Sepolia", { asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }],
    ["another network", { networkId: "eip155:1" as never }],
    ["a bad address checksum", { payer: "0x036CbD53842c5426634e7929541eC2318f3dCF7E" }],
    ["a decimal amount", { amount: "0.01" }],
    ["a zero amount", { amount: "0" }],
    ["an empty validity window", { validAfter: 5, validBefore: 5 }],
    ["a negative time", { validAfter: -1 }],
  ])("refuses %s", (_, over) => {
    expect(() => parsePaymentInput(input(over))).toThrow(/^(?!.*abab)/);
  });
  it("accepts the official checksummed address, numbers and uppercase hex", () => {
    const q = parsePaymentInput(input({ asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", validAfter: 0, validBefore: 10, txHash: TX.replace("7a", "7A") }));
    expect(q).toMatchObject({ asset: "0x036cbd53842c5426634e7929541ec2318f3dcf7e", validAfter: 0n, txHash: TX });
  });
});

it("the source only names read-only RPC methods", () => {
  const dir = new URL("../src/", import.meta.url);
  const all = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  expect([...new Set(all.match(/\beth_\w+/g))].sort()).toEqual(["eth_call", "eth_chainId", "eth_getBlockByNumber", "eth_getLogs", "eth_getTransactionReceipt"]);
  expect(all).not.toMatch(/privateKeyTo|signTypedData|sendRawTransaction|walletClient|process\.env/);
});
