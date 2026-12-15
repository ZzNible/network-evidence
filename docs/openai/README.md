![Network Evidence](NE.png)

# Network Evidence · user guide

Connect the plugin to the public [Network Evidence service](https://github.com/ZzNible/network-evidence/blob/main/docs/START_HERE.md). The connection uses anonymous Streamable HTTP. No wallet, RPC provider, API key or sign-in to Network Evidence is needed. The service processes your tool inputs remotely using offline evidence. Use public or synthetic data only.

## First check

Ask “Does zksys-genesis-20261118 demonstrate a real ZK proof or establish finality?”

Look for the historical public testnet label and V8 MOCK TYPE 3. The sample does not establish a real ZK proof or ChainLock finality. Current availability remains unknown. Ask which evidence is missing before drawing a conclusion.

## Other workflows

| Question | Evidence |
|---|---|
| Which networks are declared? | Five fixed profiles. Current availability is unassessed. |
| What does f2 demonstrate? | A historical Base Sepolia ERC-4337 UserOperation inside a transaction. |
| Compare f1 and f3. | Partial x402 correlations from Base and Solana. Neither supplies a blanket payment guarantee. |
| What is synthetic-local-core-golden? | A local synthetic integration fixture. |
| Run the bundled Base Sepolia discovery demo. | The supplied synthetic snapshot yields a conditional classification. The calculation is reverified against the supplied inputs. |

For a custom comparison provide a public request ID, timestamp, requirements and one to sixteen complete candidate contexts. Each includes the network, environment, manifest, snapshot and candidate ID. The example in the plugin shows the expected encoding.

Ask for the exact network, action, evidence source and limitation. Never equate transaction inclusion, execution, observed effect, settlement and finality. No tool monitors a live network, handles a transfer, signs anything or selects a network for you.

[Support](https://github.com/ZzNible/network-evidence/issues) · [Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ZzNible%2Fnetwork-evidence/versions/0.0.3) · [Signed source](https://github.com/ZzNible/network-evidence/releases/tag/v1.4.1)

## Installation and review

Use the anonymous Streamable HTTP endpoint `https://network-evidence-mcp-jrkc26rjga-ew.a.run.app/mcp`. The official remote [Registry record](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ZzNible%2Fnetwork-evidence/versions/0.0.3) describes the connection. This repository does not establish a listing in the OpenAI directory.

[Download the technical walkthrough](./Codex-walkthrough.webm) and open it in a WebM-compatible player. It shows selected results from real tool calls in a scripted Codex test console, including a rejected unknown case.

[Privacy](PRIVACY.md) · [Terms](TERMS.md) · [Support](SUPPORT.md)
