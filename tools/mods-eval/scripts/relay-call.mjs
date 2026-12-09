/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Calls Spotfire's tools through a mod project's MCP relay, as the coding agent does, to check behaviour in live
// Spotfire by hand. Run it in the project folder, with the project's `npm run dev` running and Spotfire paired:
//   node <harness>/scripts/relay-call.mjs --list
//   node <harness>/scripts/relay-call.mjs get_mod_status '{}'
//   node <harness>/scripts/relay-call.mjs run_verification '{"modId":"starter","scriptId":"describe-table","arguments":{"dataTable":"/Analysis/Data/Tables[...]"}}'
// Several <tool> '<json>' pairs run in order. Uses the project's own @modelcontextprotocol/sdk and mods-dev-server.
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const sdk = path.resolve("node_modules", "@modelcontextprotocol", "sdk", "dist", "esm", "client");
const relay = path.join("node_modules", "@spotfire", "mods-dev-server", "mcp.js");
if (!existsSync(sdk) || !existsSync(relay)) {
    console.error("Run this in a mod project folder after npm install (no @modelcontextprotocol/sdk or mods-dev-server here).");
    process.exit(2);
}
const { Client } = await import(pathToFileURL(path.join(sdk, "index.js")).href);
const { StdioClientTransport } = await import(pathToFileURL(path.join(sdk, "stdio.js")).href);

const transport = new StdioClientTransport({ command: process.execPath, args: [relay, "--attach"], cwd: process.cwd(), stderr: "pipe" });
const client = new Client({ name: "relay-call", version: "1.0.0" });
await client.connect(transport);
// Spotfire's tools appear a moment after attaching.
for (let i = 0; i < 20 && (await client.listTools()).tools.length === 0; i++) {
    await new Promise((r) => setTimeout(r, 500));
}
const args = process.argv.slice(2);
if (args.length === 0 || args[0] === "--list") {
    console.log((await client.listTools()).tools.map((t) => t.name).join(", ") || "(no tools: is Spotfire paired? npm run dev:status)");
} else {
    for (let i = 0; i < args.length; i += 2) {
        const r = await client.callTool({ name: args[i], arguments: JSON.parse(args[i + 1] ?? "{}") });
        console.log(`== ${args[i]}${r.isError ? " (error)" : ""}`);
        for (const c of r.content ?? []) {
            if (c.type === "text") console.log(c.text);
        }
    }
}
await client.close();
