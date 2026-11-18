/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { McpClient } from "../src/mcpClient.js";
import { findPairingUrl, RELAY_STATE_DIR, relayStates, startRelayBridge } from "../src/relay.js";
import { tempDir } from "./helpers.js";

test("the pairing URL is the relay's latest one; the server URL drops the key", () => {
    const output =
        "Mod server ready\nConnect Spotfire to http://127.0.0.1:53817/#key=ab12\n" +
        "Pairing URL expired. Press R to generate a new URL.\nConnect Spotfire to http://127.0.0.1:53817/#key=cd34\n";
    assert.deepEqual(findPairingUrl(output), {
        connectionUrl: "http://127.0.0.1:53817/#key=cd34",
        serverUrl: "http://127.0.0.1:53817/",
        port: 53817
    });
    assert.equal(findPairingUrl("Mod server ready\n"), null);
});

test("relay states are read from the home folder's relay directory", async () => {
    const home = await tempDir();
    assert.deepEqual(await relayStates(home), []);
    await mkdir(path.join(home, RELAY_STATE_DIR));
    await writeFile(path.join(home, RELAY_STATE_DIR, "abc-123.json"), JSON.stringify({ pid: 123, port: 4567, token: "t" }));
    await writeFile(path.join(home, RELAY_STATE_DIR, "broken.json"), "{");
    assert.deepEqual(await relayStates(home), [{ pid: 123, port: 4567, file: "abc-123.json" }]);
});

/** Answers like the relay's attach adapter: one JSON-RPC message per line; `crash` exits with a message. */
const FAKE_ATTACH = `
let buf = "";
process.stdin.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\\n")) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (m.id === undefined) continue;
        const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n");
        if (m.method === "initialize") reply({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "fake" } });
        else if (m.method === "tools/list") reply({ tools: [{ name: "connect_mod" }, { name: "relay_probe" }] });
        else if (m.params?.name === "crash") { process.stderr.write("Found 2 running development relays for this project."); process.exit(3); }
        else reply({ content: [{ type: "text", text: JSON.stringify({ session: process.pid }) }] });
    }
});
`;

test("the bridge gives each MCP session its own attach adapter and passes requests through", async () => {
    const dir = await tempDir();
    const script = path.join(dir, "fake-attach.cjs");
    await writeFile(script, FAKE_ATTACH);
    const bridge = await startRelayBridge({
        workspaceDir: dir,
        env: process.env,
        attachCommand: { command: process.execPath, args: [script] }
    });
    try {
        const a = new McpClient(bridge.url);
        const b = new McpClient(bridge.url);
        await a.initialize();
        await b.initialize();
        assert.deepEqual((await a.listTools()).map((t) => t.name), ["connect_mod", "relay_probe"]);
        const pid = (c: McpClient) =>
            c.callTool("probe").then((r) => JSON.parse((r as { content: { text: string }[] }).content[0]!.text).session);
        assert.notEqual(await pid(a), await pid(b), "one adapter per session");

        await assert.rejects(a.callTool("crash"), /attach adapter exited \(3\): Found 2 running development relays/);
        assert.ok(await pid(b), "the other session still works");

        const stray = await fetch(bridge.url, {
            method: "POST",
            headers: { "content-type": "application/json", "mcp-session-id": "nope" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
        });
        assert.equal(stray.status, 404);
        await b.close();
    } finally {
        await bridge.stop();
    }
});
