/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { McpClient } from "../src/mcpClient.js";
import { startMcpProxy } from "../src/mcpProxy.js";
import {
    backgroundOutputFiles,
    findPairingUrl,
    projectMcpServer,
    RELAY_STATE_DIR,
    relayStates,
    startRelayBridge
} from "../src/relay.js";
import { SHIM_SCRIPT } from "../src/runner.js";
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
    // The short key after a bare # (dev server from 3 Dec), and an agent's redacted copy, which is no URL.
    assert.equal(findPairingUrl("Connect Spotfire to http://127.0.0.1:6400/#a56b-12ca\n")?.connectionUrl, "http://127.0.0.1:6400/#a56b-12ca");
    assert.equal(findPairingUrl("Connect Spotfire to http://127.0.0.1:6400/#…"), null);
    assert.equal(findPairingUrl("paste `http://127.0.0.1:6400/#a56b-12ca` into Development server URL")?.serverUrl, "http://127.0.0.1:6400/");
    assert.equal(findPairingUrl("paste `http://127.0.0.1:<port>/#xxxx-xxxx`"), null);
});

test("relay states are read from the home folder's relay directory, without those a killed relay left behind", async () => {
    const home = await tempDir();
    assert.deepEqual(await relayStates(home), []);
    await mkdir(path.join(home, RELAY_STATE_DIR));
    const pid = process.pid;
    await writeFile(path.join(home, RELAY_STATE_DIR, `abc-${pid}.json`), JSON.stringify({ pid, port: 4567, token: "t" }));
    // A process id no process has: Windows and POSIX ids are multiples of 4 well below this.
    await writeFile(path.join(home, RELAY_STATE_DIR, "abc-2147483646.json"), JSON.stringify({ pid: 2147483646, port: 4568, token: "t" }));
    await writeFile(path.join(home, RELAY_STATE_DIR, "broken.json"), "{");
    assert.deepEqual(await relayStates(home), [{ pid, port: 4567, file: `abc-${pid}.json` }]);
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
        else if (m.params?.name === "notify") { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/tools/list_changed" }) + "\\n"); reply({ content: [] }); }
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

test("the project's spotfire server is read from .mcp.json; background output files from a tool result", async () => {
    const dir = await tempDir();
    assert.equal(await projectMcpServer(dir), null);
    await writeFile(
        path.join(dir, ".mcp.json"),
        JSON.stringify({
            mcpServers: {
                spotfire: { type: "stdio", command: "node", args: ["node_modules/@spotfire/mods-dev-server/mcp.js", "--attach"] }
            }
        })
    );
    assert.deepEqual(await projectMcpServer(dir), {
        command: process.execPath,
        args: ["node_modules/@spotfire/mods-dev-server/mcp.js", "--attach"]
    });
    await writeFile(path.join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { spotfire: { type: "http", url: "http://x/mcp" } } }));
    assert.equal(await projectMcpServer(dir), null, "not a stdio server");
    assert.deepEqual(
        backgroundOutputFiles(
            "Command running in background with ID: b1a. Output is being written to: C:\\Temp\\claude\\x\\tasks\\b1a.output. You will be notified."
        ),
        ["C:\\Temp\\claude\\x\\tasks\\b1a.output"]
    );
});

/** Starts the shim as the agent's client would, and talks to it over stdio. */
function startShim(proxyUrl: string, notificationsUrl: string) {
    const child = spawn(process.execPath, [SHIM_SCRIPT, "--proxy", proxyUrl, "--notifications", notificationsUrl], {
        stdio: ["pipe", "pipe", "pipe"]
    });
    const received: Record<string, unknown>[] = [];
    let waiting: (() => void) | null = null;
    let buf = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d: string) => {
        buf += d;
        let i: number;
        while ((i = buf.indexOf("\n")) >= 0) {
            received.push(JSON.parse(buf.slice(0, i)));
            buf = buf.slice(i + 1);
            waiting?.();
        }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (d: string) => (stderr += d));
    const exited = new Promise<number | null>((resolve) => child.on("exit", resolve));
    const next = async (match: (m: Record<string, unknown>) => boolean) => {
        for (;;) {
            const found = received.find(match);
            if (found) {
                return found;
            }
            await new Promise<void>((resolve) => (waiting = resolve));
        }
    };
    const send = (m: object) => child.stdin.write(JSON.stringify(m) + "\n");
    const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } };
    return { child, send, next, exited, init, stderr: () => stderr };
}

test("the shim is the project's server behind the proxy: calls are logged, the relay's notifications come back", async () => {
    const dir = await tempDir();
    const script = path.join(dir, "fake-attach.cjs");
    await writeFile(script, FAKE_ATTACH);
    const attaches: [boolean, string | null][] = [];
    const bridge = await startRelayBridge({
        workspaceDir: dir,
        env: process.env,
        attachCommand: async () => ({ command: process.execPath, args: [script] }),
        onAttach: (ok, why) => attaches.push([ok, why])
    });
    const proxy = await startMcpProxy({ upstreamUrl: bridge.url, port: 0, allowedTools: ["connect_mod", "probe", "notify"] });
    const shim = startShim(proxy.url, bridge.notificationsUrl);
    try {
        shim.send(shim.init);
        assert.ok((await shim.next((m) => m.id === 1)).result);
        assert.deepEqual(attaches, [[true, null]]);
        shim.send({ jsonrpc: "2.0", method: "notifications/initialized" });
        shim.send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
        const listed = (await shim.next((m) => m.id === 2)).result as { tools: { name: string }[] };
        assert.deepEqual(listed.tools.map((t) => t.name), ["connect_mod"], "the proxy's allow-list applies");
        shim.send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "notify", arguments: {} } });
        await shim.next((m) => m.id === 3);
        assert.equal((await shim.next((m) => m.method === "notifications/tools/list_changed")).method, "notifications/tools/list_changed");
        shim.child.stdin.end();
        assert.equal(await shim.exited, 0);
        const log = await proxy.stop();
        assert.deepEqual(log.calls.map((c) => c.tool), ["notify"]);
    } finally {
        shim.child.kill();
        await proxy.stop();
        await bridge.stop();
    }
});

test("with no relay to attach to, the shim fails initialize and exits, as the attach adapter does", async () => {
    const dir = await tempDir();
    const script = path.join(dir, "no-relay.cjs");
    await writeFile(script, `process.stderr.write("No development server is running. Run npm run dev in the project first.\\n"); process.exit(1);`);
    const attaches: [boolean, string | null][] = [];
    const bridge = await startRelayBridge({
        workspaceDir: dir,
        env: process.env,
        attachCommand: { command: process.execPath, args: [script] },
        onAttach: (ok, why) => attaches.push([ok, why])
    });
    const proxy = await startMcpProxy({ upstreamUrl: bridge.url, port: 0 });
    const shim = startShim(proxy.url, bridge.notificationsUrl);
    try {
        shim.send(shim.init);
        const reply = (await shim.next((m) => m.id === 1)) as { error?: { message: string } };
        assert.match(reply.error!.message, /No development server is running/);
        assert.equal(attaches.length, 1);
        assert.equal(attaches[0]![0], false);
        assert.match(attaches[0]![1]!, /No development server is running/);
        assert.equal(await shim.exited, 1);
        assert.match(shim.stderr(), /No development server is running/);
    } finally {
        shim.child.kill();
        await proxy.stop();
        await bridge.stop();
    }
});
