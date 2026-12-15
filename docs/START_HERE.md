# Start here — public MCP preview and local evidence

**Network Evidence (NE)** helps an agent distinguish what an exact blockchain action **actually shows** from what an application **claims**. Results record evidence sources and explicit limits; a successful transaction is **not** automatically settlement or finality.

## Connect to the public MCP preview

Use Streamable HTTP at `https://network-evidence-mcp-jrkc26rjga-ew.a.run.app/mcp` without an API key. The server processes requests remotely and uses offline evidence. Send only public or synthetic inputs. Keep confidential data, wallet secrets, tokens and private RPC URLs out of requests. You can also [run NE locally](#2--connect-an-agent-same-machine).

The public MCP preview runs the signed [v1.4.1](https://github.com/ZzNible/network-evidence/releases/tag/v1.4.1) source at commit `f60ea0da09482f175562a6125e97a1e6594de385`. The [Registry record 0.0.3](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ZzNible%2Fnetwork-evidence/versions/0.0.3) identifies the remote connection. Version 0.0.2 remains deprecated. The runtime version in [the health response](https://network-evidence-mcp-jrkc26rjga-ew.a.run.app/health) is a separate identifier. The source archive’s `server.json` predates the new Registry record.

Choose one client and run its command in the project where you want to use NE.

**Codex**

```bash
codex mcp add ne-public --url https://network-evidence-mcp-jrkc26rjga-ew.a.run.app/mcp
codex mcp list
```

**Claude Code**

```bash
claude mcp add --transport http ne-public https://network-evidence-mcp-jrkc26rjga-ew.a.run.app/mcp
claude mcp get ne-public
```

Start a new client session. For clients that support custom remote MCP connections, enter the same URL with authentication set to None. A Registry record does not install a ChatGPT app.

Try asking your agent to run the following check.

> Call get_reviewed_evidence_case with caseId zksys-genesis-20261118. Report the evidence class, liveObservation, currentAvailability and what the result cannot establish.

Expect a historical testnet fixture, MOCK TYPE 3, `liveObservation: false` and `currentAvailability: unknown`. This example cannot establish a real ZK proof, current availability or settlement.

| Tool | What to try |
|---|---|
| `list_network_profiles` | Read the published capabilities. Current availability is unassessed. |
| `discover_network_candidates` | Supply your own public snapshots and requirements for a verified comparison. |
| `get_reviewed_evidence_case` | Use `f1`, `f2`, `f3`, `synthetic-local-core-golden` or `zksys-genesis-20261118`. |

Only these three read-only tools are enabled. There is no live RPC, signing or submission. The preview admits one request at a time with a shared limit of 24 counted operations per minute per process. Respect `Retry-After` on HTTP 429. Use POST for MCP. Opening `/mcp` in a browser can return 405. Use a server-side client, since cross-origin browser requests are restricted.

Remove the connection with `codex mcp remove ne-public` or `claude mcp remove ne-public -s local`.

## Local setup

Use **Node.js 22**, npm and Git. The first example works **offline after installation** on pinned public historical data; no wallet, RPC key, transaction or live blockchain lookup. Five minutes is a usability **target**, not an independently measured fresh-install time.

For the exact source used by the preview, check out `v1.4.1` before running `npm ci`.

## 1 — See a verified example without an agent

In a terminal:

```bash
git clone https://github.com/ZzNible/network-evidence.git
cd network-evidence
npm ci
npm run -s demo:core-hub-lens
```

The last command checks a recorded **Base Sepolia ERC-4337** example through Core → Hub → Lens. It replays a public fixture; it does **not** fetch a fresh transaction or claim that an event is finalized. On normal broadband, this is intended as a short first run; the five-minute goal depends on Node/npm/network speed.

For local PoDA observation summaries, see the [PoDA guide](PODA.md).

**Expected summary:** Core replay consistent; UserOperation supported; Hub equality gate passed; **finality not established**. The result and its provenance are described in the [exact-case demo guide](../examples/core-hub-lens/README.md). This is a historical fixture, not a live transaction or wallet/payment workflow.

## 2 — Connect an agent (same machine)

In terminal A, from the same checkout:

```bash
npm run -s mcp:serve
```

The server listens on `http://127.0.0.1:4178/mcp` and reports health at `http://127.0.0.1:4178/healthz`. In terminal B, verify the real MCP protocol:

```bash
npm run -s mcp:smoke -- --url http://127.0.0.1:4178/mcp
```

With `--url`, the smoke targets the server already running in terminal A. Run standalone without `--url`, `npm run -s mcp:smoke` starts its own loopback server for the check.

Then choose **one** agent client (one that runs on the *same machine* as the server):

**Claude Code (CLI):**

```bash
claude mcp add --transport http ne-local http://127.0.0.1:4178/mcp
claude mcp list
```

**Codex CLI (actual agent call tested with CLI 0.166.0):**

```bash
codex mcp add ne-local --url http://127.0.0.1:4178/mcp
codex mcp list
```

Remove the optional saved configuration later with `codex mcp remove ne-local`. This uses the locally running server and does not connect to an NE hosted service.

**Cursor:** in `~/.cursor/mcp.json` (merge into your existing `mcpServers` if you already use one):

```json
{
  "mcpServers": {
    "ne-local": {
      "url": "http://127.0.0.1:4178/mcp"
    }
  }
}
```

**VS Code / Copilot (GUI not independently tested):** in the **Copilot** harness, choose **Chat: Open Customizations -> MCP Servers -> Add Server** and select a destination such as **Copilot Global** or workspace-root `.mcp.json` when offered. For a shared workspace, create `.mcp.json` at the root with the **portable** Copilot schema:

```json
{
  "mcpServers": {
    "ne-local": {
      "type": "http",
      "url": "http://127.0.0.1:4178/mcp",
      "tools": ["*"]
    }
  }
}
```

For user-wide configuration, the same `mcpServers` format belongs in `~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json`). Do **not** use the older workspace `.vscode/mcp.json` `servers` format for new Copilot setups: it targets the deprecated Local harness and can require explicit forwarding/migration. The [current official configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) explains both formats. For remote/Dev Containers, make sure `127.0.0.1` reaches the server from the **agent execution host**.


**Client verification scope:** actual local tool calls were tested using Claude Code and Codex **CLI**; the Cursor and VS Code **GUI workflows have not been independently tested**. A successful configuration or protocol smoke does not establish that a particular GUI agent used the tool.

Now ask your agent:

> Use Network Evidence's `get_reviewed_evidence_case` tool with case ID `f2`. Explain what is supported, what is unknown, and the stated limitations. Do not substitute an online search.

**Important:** this default local server intentionally exposes **three offline, read-only tools**. It does **not** independently access live RPC or expose the three separately hosted/opt-in live tools. Connecting an agent is not proof that the user has a hosted service.

**Opt-in real-network investigation (requires Internet):** if you want to
query an exact Base or Solana transaction instead of only reviewed examples,
stop the first MCP server and restart it with
`NE_MCP_MULTICHAIN_ENABLED=1 npm run -s mcp:serve`. The same localhost MCP URL
then offers six read-only tools, including
`resolve_transaction_evidence`. Only four fixed Base/Solana network
profiles are supported; RPCs are third-party public services, not owned by
Network Evidence. No wallet, gas payment, settlement or finality is inferred.
See [local live mode](../packages/mcp/README.md#local-live-rpc-mode-opt-in-six-tools-read-only).

## 3 — View the same kind of evidence in NE Maps

Stop the local MCP server or open another terminal; run:

```bash
npm run -s maps:serve
```

Open `http://127.0.0.1:4177/` to explore the generic case atlas. Labels such as *unknown*, *unavailable* and *insufficient* are intentional. NE Maps does not upgrade an observation into finality or settlement.

**My cases** is intentionally empty. Click **Examples** or open `http://127.0.0.1:4177/#/examples` to see the included cases.

## Troubleshooting and trust boundaries

- **Connection refused?** Keep `npm run -s mcp:serve` running in terminal A; check `http://127.0.0.1:4178/healthz`. Another process may be using port 4178.
- **Agent on another host?** Use the [public MCP preview](#connect-to-the-public-mcp-preview) for public examples or run the local server on the agent’s host.
- **Only three tools listed?** That is correct for the local offline default. Do not expect the six-tool historical beta to be available at an archived URL.
- **What if a result says `supported`?** It only supports the *exact dimension* evaluated, with the stated evidence basis. Contract execution is not protocol settlement, OP Stack withdrawal finalization or physical-world truth.
- **Security:** v1.2.0 contained a transitive Hono advisory. The separately signed **v1.2.1** source updated Hono to 4.13.18; GitHub and npm advisories were zero after re-indexing on 13 November 2026. This is a dated dependency check, **not** a production-hosting security certification.

- **Old Registry configuration?** Select [0.0.3](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ZzNible%2Fnetwork-evidence/versions/0.0.3) and check that the client lists exactly the three tools above.

More details: [MCP server and limits](../packages/mcp/README.md) · [Reproducibility and provenance](release/REPRODUCTION.md) · [Case examples](USE_CASES.md) · [Source releases](https://github.com/ZzNible/network-evidence/releases) · [Security boundaries](../SECURITY_BOUNDARIES.md).

Client documentation checked when this guide was prepared: [Claude Code](https://code.claude.com/docs/en/mcp), [Cursor](https://cursor.com/docs/mcp), [VS Code Copilot](https://code.visualstudio.com/docs/agents/reference/mcp-configuration). Client interfaces and paths can change; the service's HTTP protocol is independently exercised by `mcp:smoke`, but the example vendor UIs are not claimed to have been manually tested in this release.
