![Network Evidence](NE.png)

# Network Evidence support

For general help, open a [public issue](https://github.com/ZzNible/network-evidence/issues). Include your client and version, plugin version, tool name, approximate UTC time, HTTP status and a public case ID if relevant. Explain the expected outcome and the observed behavior. Never include chat transcripts, wallet addresses, private inputs, tokens or unredacted logs.

For security or privacy concerns, request a private channel without disclosing details. For a vulnerability, use GitHub’s private reporting option if enabled. No response-time commitment is implied.

## Troubleshooting

- Use the [connection guide](https://github.com/ZzNible/network-evidence/blob/main/docs/START_HERE.md). Verify the three offline tools. Stop if your client lists live tools or the historical six-tool beta.
- An ordinary browser GET on /mcp can return 405. Use an MCP client with Streamable HTTP. Check [service health](https://network-evidence-mcp-jrkc26rjga-ew.a.run.app/health) separately.
- A 403 may indicate a mismatched origin. Use the exact official endpoint in a supported server-side client.
- A 429 indicates a shared limit. Wait for Retry-After and send one operation at a time.
- For invalid input, verify the case ID or provide a complete wire-format snapshot. For a timeout or 5xx, report a service problem. No conclusion about chain health follows.
