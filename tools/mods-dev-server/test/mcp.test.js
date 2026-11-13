/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const { WebSocket } = require("ws");

describe("MCP relay spike", function () {
    this.timeout(15000);
    const uri = "spotfire-relay://spike/probe";
    let root;
    let client;
    let transport;
    let connection;
    let diagnostics;
    let protocolErrors;
    let sockets;

    beforeEach(async () => {
        root = await fs.mkdtemp(path.join(os.tmpdir(), "spotfire-relay-test-"));
        await fs.mkdir(path.join(root, "served"));
        await fs.writeFile(path.join(root, "pairing.txt"), "stale pairing URL");
        sockets = [];
        diagnostics = "";
        protocolErrors = [];
        transport = new StdioClientTransport({
            command: process.execPath,
            args: [
                path.resolve("mcp.js"), "--root", path.join(root, "served"),
                "--port", "0", "--origin", "http://localhost", "--timeout", "300",
                "--connection-file", path.join(root, "pairing.txt")
            ],
            stderr: "pipe"
        });
        const address = new Promise(resolve => {
            transport.stderr.on("data", chunk => {
                diagnostics += chunk;
                const match = /Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/#key=[a-f0-9]+)/.exec(diagnostics);
                if (match) {
                    resolve(new URL(match[1]));
                }
            });
        });
        client = new Client({ name: "relay-spike-test", version: "1" });
        client.onerror = error => protocolErrors.push(error);
        await client.connect(transport);
        connection = await address;
    });

    afterEach(async () => {
        for (const socket of sockets) {
            socket.terminate();
        }
        await client?.close();
        if (root) {
            await fs.rm(root, { recursive: true, force: true });
        }
        assert.deepEqual(protocolErrors.map(error => error.message), []);
    });

    async function attach(key = connection.hash.slice("#key=".length)) {
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`, { origin: "http://localhost" });
        sockets.push(socket);
        await once(socket, "open");
        const reply = once(socket, "message");
        socket.send(JSON.stringify({ type: "attach", version: 1, key }));
        return { socket, reply };
    }

    it("initializes without a manifest but refuses to fabricate a backend response", async () => {
        const listed = await client.listResources();
        assert.equal(listed.resources[0].uri, uri);
        await assert.rejects(client.readResource({ uri }), /No Spotfire analysis is connected/);
        assert.match(diagnostics, /Could not find a mod-manifest/);
    });

    it("discovers the diagnostic tool and resource without templates", async () => {
        assert.deepEqual(await client.listResourceTemplates(), { resourceTemplates: [] });
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["relay_probe"]);
        assert.equal((await client.listResources()).resources[0].uri, uri);
    });

    it("requires a real backend response for the diagnostic tool", async () => {
        await assert.rejects(client.callTool({ name: "relay_probe" }), /No Spotfire analysis is connected/);
        await assert.rejects(client.callTool({ name: "unknown" }), /Expected relay_probe/);
        await assert.rejects(client.callTool({ name: "relay_probe", arguments: { nonce: "caller-supplied" } }), /no arguments/);
        const { socket, reply } = await attach();
        await reply;
        const request = once(socket, "message");
        const result = client.callTool({ name: "relay_probe", arguments: {} });
        const message = JSON.parse((await request)[0].toString());
        const receipt = {
            nonce: message.nonce, clientType: "test-backend",
            documentViewId: "tool-document", receivedAt: new Date().toISOString()
        };
        socket.send(JSON.stringify({ type: "result", id: message.id, result: receipt }));
        assert.deepEqual((await result).content, [{ type: "text", text: JSON.stringify(receipt) }]);

        const failedRequest = once(socket, "message");
        const failed = assert.rejects(client.callTool({ name: "relay_probe" }), /backend unavailable/);
        const next = JSON.parse((await failedRequest)[0].toString());
        socket.send(JSON.stringify({ type: "error", id: next.id, error: "backend unavailable" }));
        await failed;
    });

    it("writes the current pairing URL outside the served root", async () => {
        const saved = new URL((await fs.readFile(path.join(root, "pairing.txt"), "utf8")).trim());
        assert.equal(saved.href, connection.href);
        const { reply } = await attach(saved.hash.slice("#key=".length));
        assert.equal(JSON.parse((await reply)[0].toString()).type, "attached");
        assert.equal((await fetch(new URL("/pairing.txt", connection))).status, 404);
    });

    it("refuses a pairing file inside the served root", () => {
        const result = spawnSync(process.execPath, [
            path.resolve("mcp.js"), "--root", root, "--port", "0",
            "--origin", "http://localhost", "--connection-file", path.join(root, "secret.txt")
        ], { encoding: "utf8", timeout: 5000 });
        assert.equal(result.status, 1);
        assert.match(result.stderr, /must be outside the served root/);
        assert.equal(result.stdout, "");
    });

    it("fails startup when the pairing file cannot be written", () => {
        const result = spawnSync(process.execPath, [
            path.resolve("mcp.js"), "--root", path.join(root, "served"), "--port", "0",
            "--origin", "http://localhost", "--connection-file", path.join(root, "missing", "pairing.txt")
        ], { encoding: "utf8", timeout: 5000 });
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Relay startup failed:.*ENOENT/);
        assert.doesNotMatch(result.stderr, /Connect Spotfire to/);
        assert.equal(result.stdout, "");
    });

    it("correlates ten backend responses and keeps HTTP diagnostics off stdout", async () => {
        const { socket, reply } = await attach();
        assert.equal(JSON.parse((await reply)[0].toString()).type, "attached");
        const received = new Set();
        socket.on("message", data => {
            const message = JSON.parse(data.toString());
            received.add(message.nonce);
            socket.send(JSON.stringify({
                type: "result", id: message.id,
                result: {
                    nonce: message.nonce, clientType: "test-backend",
                    documentViewId: "test-document", receivedAt: new Date().toISOString()
                }
            }));
        });
        for (let i = 0; i < 10; i++) {
            const result = await client.readResource({ uri });
            const receipt = JSON.parse(result.contents[0].text);
            assert.ok(received.has(receipt.nonce));
            assert.equal(receipt.documentViewId, "test-document");
        }
        assert.equal(received.size, 10);
        assert.equal((await fetch(new URL("/@spotfire/api/info", connection))).status, 200);
        assert.equal((await fetch(new URL("/missing-file", connection))).status, 404);
        await client.listResources();
        assert.ok(diagnostics.includes("GET /missing-file"), "HTTP diagnostics should be on stderr.");
    });

    it("rejects a wrong key without consuming the target slot", async () => {
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`, { origin: "http://localhost" });
        sockets.push(socket);
        await once(socket, "open");
        const closed = once(socket, "close");
        socket.send(JSON.stringify({ type: "attach", version: 1, key: "wrong" }));
        assert.equal((await closed)[0], 1008);
        const { reply } = await attach();
        assert.equal(JSON.parse((await reply)[0].toString()).type, "attached");
    });

    it("rejects an unapproved browser origin", async () => {
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`, { origin: "https://unapproved.example" });
        sockets.push(socket);
        const [error] = await once(socket, "error");
        assert.match(error.message, /403/);
    });

    it("fails a pending request on disconnect and does not replay it", async () => {
        const { socket, reply } = await attach();
        await reply;
        const probe = once(socket, "message");
        const result = assert.rejects(client.readResource({ uri }), /disconnected.*unknown/);
        await probe;
        socket.close();
        await result;
        const next = await attach();
        await next.reply;
        const received = [];
        next.socket.on("message", data => {
            const message = JSON.parse(data.toString());
            received.push(message.id);
            next.socket.send(JSON.stringify({
                type: "result", id: message.id,
                result: {
                    nonce: message.nonce, clientType: "test-backend",
                    documentViewId: "next-document", receivedAt: new Date().toISOString()
                }
            }));
        });
        const receipt = JSON.parse((await client.readResource({ uri })).contents[0].text);
        assert.deepEqual(received, [receipt.nonce]);
    });

    it("times out a silent backend and rejects a second analysis", async () => {
        const first = await attach();
        await first.reply;
        const second = new WebSocket(`ws://${connection.host}/mcp-relay`, { origin: "http://localhost" });
        sockets.push(second);
        await once(second, "open");
        const closed = once(second, "close");
        second.send(JSON.stringify({ type: "attach", version: 1, key: connection.hash.slice("#key=".length) }));
        assert.equal((await closed)[0], 1013);
        await assert.rejects(client.readResource({ uri }), /timed out/);
    });
});
