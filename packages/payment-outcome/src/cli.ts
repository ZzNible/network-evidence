#!/usr/bin/env node
/** MCP over stdio. stdout carries protocol messages only. */
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";

import { createServer, SERVER_NAME, SERVER_VERSION } from "./server.js";

const args = process.argv.slice(2);
if (args.length > 0) {
  const version = args.length === 1 && args[0] === "--version";
  process.stderr.write(version ? `${SERVER_VERSION}\n` : `${SERVER_NAME} ${SERVER_VERSION}: MCP server over stdio, takes no options. Add it to your MCP client; see README.md.\n`);
  process.exit(version || args[0] === "--help" ? 0 : 1);
}
await createServer((url, init) => fetch(url, init)).connect(new StdioServerTransport());
