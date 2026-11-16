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
const { ToolListChangedNotificationSchema } = require("@modelcontextprotocol/sdk/types.js");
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
        await start();
    });

    async function start(args = []) {
        diagnostics = "";
        transport = new StdioClientTransport({
            command: process.execPath,
            args: [
                path.resolve("mcp.js"), "--root", path.join(root, "served"),
                "--port", "0", "--timeout", "300",
                "--connection-file", path.join(root, "pairing.txt"), ...args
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
    }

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

    async function attach(key = connection.hash.slice("#key=".length), version = 1, development = {}, origin = "http://localhost") {
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`, origin === null ? {} : { origin });
        sockets.push(socket);
        await once(socket, "open");
        const reply = once(socket, "message");
        socket.send(JSON.stringify({ type: "attach", version, key, ...development }));
        return { socket, reply };
    }

    it("discovers capabilities and watches an optional nested manifest without reload clients", async () => {
        const info = await (await fetch(new URL("/@spotfire/api/info", connection))).json();
        assert.deepEqual(info.capabilities, { developmentConnection: 1, mcpRelay: 2 });
        const { socket, reply } = await attach(undefined, 2, {
            developmentConnection: 1, manifestPath: "/nested/mod-manifest.json"
        });
        const attached = JSON.parse((await reply)[0].toString());
        assert.deepEqual(attached.manifest, { state: "missing" });
        const filename = path.join(root, "served", "nested", "mod-manifest.json");
        await fs.mkdir(path.dirname(filename));
        async function change(action, state) {
            const message = once(socket, "message");
            await action();
            const changed = JSON.parse((await message)[0].toString());
            assert.equal(changed.type, "manifestChanged");
            assert.equal(changed.generation, attached.generation);
            assert.equal(changed.manifest.state, state);
            return changed.manifest;
        }
        const first = await change(() => fs.writeFile(filename, '{"name":"first"}'), "present");
        await change(() => fs.writeFile(filename, "{"), "invalid");
        await change(() => fs.unlink(filename), "missing");
        const restored = await change(() => fs.writeFile(filename, '{"name":"restored"}'), "present");
        assert.notEqual(first.revision, restored.revision);
        const replaced = await change(async () => {
            await fs.writeFile(`${filename}.tmp`, '{"name":"replaced"}');
            await fs.rename(`${filename}.tmp`, filename);
        }, "present");
        assert.notEqual(restored.revision, replaced.revision);
        assert.equal(socket.readyState, WebSocket.OPEN);
    });

    it("initializes without a manifest but refuses to fabricate a backend response", async () => {
        const listed = await client.listResources();
        assert.ok(listed.resources.some(resource => resource.uri === uri));
        await assert.rejects(client.readResource({ uri }), /No Spotfire analysis is connected/);
        assert.match(diagnostics, /Could not find a mod-manifest/);
    });

    it("discovers the diagnostic tool and resource without templates", async () => {
        assert.deepEqual(await client.listResourceTemplates(), { resourceTemplates: [] });
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["relay_probe"]);
        assert.deepEqual((await client.listResources()).resources.map(resource => resource.uri), [
            "spotfire-relay://document/instructions", uri
        ]);
    });

    it("requires a real backend response for the diagnostic tool", async () => {
        await assert.rejects(client.callTool({ name: "relay_probe" }), /No Spotfire analysis is connected/);
        await assert.rejects(client.callTool({ name: "unknown" }), /No Spotfire analysis is connected/);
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

    it("routes live discovery, instructions and complete MCP tool results after version 2 pairing", async () => {
        const changes = [];
        client.setNotificationHandler(ToolListChangedNotificationSchema, notification => changes.push(notification));
        const { socket, reply } = await attach(undefined, 2);
        const attachment = JSON.parse((await reply)[0].toString());
        assert.equal(attachment.version, 2);
        assert.equal(typeof attachment.generation, "string");
        const tools = [{
            name: "read_document", description: "Read this view",
            inputSchema: { type: "object", properties: { page: { type: "string" } } },
            annotations: { readOnlyHint: true, destructiveHint: false }
        }];
        const requests = [];
        const result = {
            content: [
                { type: "text", text: "Backend detail" },
                { type: "image", data: "iVBORw0KGgo=", mimeType: "image/png" }
            ],
            structuredContent: { document: "paired-view" },
            isError: true
        };
        socket.on("message", data => {
            const message = JSON.parse(data.toString());
            requests.push(message);
            assert.equal(message.generation, attachment.generation);
            const response = message.method === "tools/list" ? { tools }
                : message.method === "instructions/read" ? { instructions: "Real document guide" } : result;
            socket.send(JSON.stringify({
                type: "result", id: message.id, generation: attachment.generation, result: response
            }));
        });
        socket.send(JSON.stringify({ type: "toolsChanged", generation: attachment.generation }));
        assert.deepEqual((await client.listTools()).tools, [...tools, {
            name: "relay_probe",
            description: "Diagnostic spike only: send a nonce through the paired Spotfire browser to C# and return its receipt. Does not modify the analysis.",
            inputSchema: { type: "object", properties: {}, additionalProperties: false },
            annotations: { readOnlyHint: true, destructiveHint: false }
        }]);
        const guide = await client.readResource({ uri: "spotfire-relay://document/instructions" });
        assert.equal(guide.contents[0].text, "Real document guide");
        const params = { name: "read_document", arguments: { page: "selected" } };
        assert.deepEqual(await client.callTool(params), result);
        assert.deepEqual(requests.map(request => request.method), ["tools/list", "instructions/read", "tools/call"]);
        assert.deepEqual(requests[2].params, params);
        assert.equal(new Set(requests.map(request => request.id)).size, 3);
        socket.close();
        await once(socket, "close");
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["relay_probe"]);
        assert.ok(changes.length >= 3, "Pairing, catalogue invalidation and calls must notify MCP discovery.");
    });

    it("propagates timeouts as cancellation and does not apply a late result to the next call", async () => {
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const incoming = once(socket, "message");
        const timedOut = assert.rejects(client.callTool({ name: "write_document" }), /timed out.*unknown/);
        const first = JSON.parse((await incoming)[0].toString());
        const cancelled = once(socket, "message");
        await timedOut;
        assert.deepEqual(JSON.parse((await cancelled)[0].toString()), { type: "cancel", generation, id: first.id });
        socket.send(JSON.stringify({ type: "result", generation, id: first.id, result: { content: [{ type: "text", text: "late" }] } }));

        const next = once(socket, "message");
        const call = client.callTool({ name: "read_document" });
        const second = JSON.parse((await next)[0].toString());
        assert.notEqual(second.id, first.id);
        const result = { content: [{ type: "text", text: "current" }], isError: false };
        socket.send(JSON.stringify({ type: "result", generation, id: second.id, result }));
        assert.deepEqual(await call, result);
    });

    it("forwards MCP cancellation independently of an unfinished tool call", async () => {
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const controller = new AbortController();
        const incoming = once(socket, "message");
        const result = assert.rejects(
            client.callTool({ name: "write_document" }, undefined, { signal: controller.signal }), /abort|cancel/i);
        const request = JSON.parse((await incoming)[0].toString());
        const cancelled = once(socket, "message");
        controller.abort();
        await result;
        assert.deepEqual(JSON.parse((await cancelled)[0].toString()), { type: "cancel", generation, id: request.id });
    });

    it("accepts exactly 64 KiB and rejects one additional byte before forwarding work", async () => {
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const received = [];
        socket.on("message", data => {
            received.push(data.length);
            const request = JSON.parse(data.toString());
            socket.send(JSON.stringify({ type: "result", generation, id: request.id, result: { content: [] } }));
        });
        const empty = { name: "write_document", arguments: { text: "" } };
        const overhead = Buffer.byteLength(JSON.stringify({
            type: "request", generation, id: "0".repeat(36), method: "tools/call", params: empty
        }));
        const length = 64 * 1024 - overhead;
        await client.callTool({ name: "write_document", arguments: { text: "x".repeat(length) } });
        await assert.rejects(client.callTool({ name: "write_document", arguments: { text: "x".repeat(length + 1) } }), /64 KiB/);
        assert.deepEqual(received, [64 * 1024]);
    });

    it("fails rather than accepting a response from a previous attachment", async () => {
        const { socket, reply } = await attach(undefined, 2);
        await reply;
        const incoming = once(socket, "message");
        const failed = assert.rejects(client.callTool({ name: "read_document" }), /disconnected.*unknown/);
        const request = JSON.parse((await incoming)[0].toString());
        const closed = once(socket, "close");
        socket.send(JSON.stringify({ type: "result", id: request.id, generation: "old", result: { content: [] } }));
        assert.equal((await closed)[0], 1008);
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

    it("requires the pairing key without consuming the target slot on rejection", async () => {
        const key = connection.hash.slice("#key=".length);
        const wrongKey = (key[0] === "0" ? "1" : "0") + key.slice(1);
        for (const invalidKey of [undefined, "wrong", wrongKey]) {
            const socket = new WebSocket(`ws://${connection.host}/mcp-relay`, { origin: "https://unconfigured.example" });
            sockets.push(socket);
            await once(socket, "open");
            const closed = once(socket, "close");
            socket.send(JSON.stringify({ type: "attach", version: 1, key: invalidKey }));
            assert.equal((await closed)[0], 1008);
        }
        const { reply } = await attach(key, 1, {}, "https://unconfigured.example");
        assert.equal(JSON.parse((await reply)[0].toString()).type, "attached");
    });

    it("pairs with the URL key from changing browser origins without origin configuration", async () => {
        for (const origin of ["http://localhost:8016", "http://localhost:9123", "https://spotfire.example.com", "null", null]) {
            const { socket, reply } = await attach(undefined, 2, {}, origin);
            const attached = JSON.parse((await reply)[0].toString());
            assert.equal(attached.type, "attached");
            assert.equal(typeof attached.generation, "string");
            const closed = once(socket, "close");
            socket.close();
            await closed;
        }
    });

    it("honors an explicitly configured optional browser-origin restriction", async () => {
        await client.close();
        await start(["--origin", "http://localhost"]);
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`, { origin: "https://unapproved.example" });
        sockets.push(socket);
        const [error] = await once(socket, "error");
        assert.match(error.message, /403/);
        const { reply } = await attach();
        assert.equal(JSON.parse((await reply)[0].toString()).type, "attached");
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
