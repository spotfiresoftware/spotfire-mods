/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport, getDefaultEnvironment } = require("@modelcontextprotocol/sdk/client/stdio.js");
const { ElicitRequestSchema, ToolListChangedNotificationSchema } = require("@modelcontextprotocol/sdk/types.js");
const { WebSocket } = require("ws");

describe("MCP relay", function () {
    this.timeout(15000);
    let root;
    let client;
    let transport;
    let connection;
    let diagnostics;
    let protocolErrors;
    let sockets;
    /** Answers the relay's elicitation requests, for a client started with the elicitation capability. */
    let elicit;

    beforeEach(async () => {
        root = await fs.mkdtemp(path.join(os.tmpdir(), "spotfire-relay-test-"));
        await fs.mkdir(path.join(root, "served"));
        sockets = [];
        diagnostics = "";
        protocolErrors = [];
        await start();
    });

    // The relay mechanics tests offer every tool; "offers only reading and mod tools by default" checks the default.
    async function start(args = ["--allow-changes"], capabilities = {}) {
        diagnostics = "";
        transport = new StdioClientTransport({
            command: process.execPath,
            args: [
                path.resolve("mcp.js"), "--root", path.join(root, "served"),
                "--port", "0", "--timeout", "300", ...args
            ],
            // Every relay prints a pairing URL; don't overwrite the clipboard of whoever runs the tests.
            // The relay keeps the clients it remembers under the home directory.
            env: { ...getDefaultEnvironment(), HOME: root, USERPROFILE: root, SPOTFIRE_MODS_NO_CLIPBOARD: "1" },
            stderr: "pipe"
        });
        const address = new Promise(resolve => {
            transport.stderr.on("data", chunk => {
                diagnostics += chunk;
                const match = /Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/#[a-f0-9]{4}-[a-f0-9]{4})/.exec(diagnostics);
                if (match) {
                    resolve(new URL(match[1]));
                }
            });
        });
        client = new Client({ name: "relay-test", version: "1" }, { capabilities });
        if (capabilities.elicitation) {
            client.setRequestHandler(ElicitRequestSchema, (request, extra) => elicit(request, extra));
        }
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

    async function attach(key = connection.hash.slice(1), version = 1, origin = "http://localhost") {
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`, origin === null ? {} : { origin });
        sockets.push(socket);
        await once(socket, "open");
        const reply = once(socket, "message");
        socket.send(JSON.stringify({ type: "attach", version, key }));
        return { socket, reply };
    }

    /**
     * Opens a relay socket that asks for its own pairing key, and returns the key the terminal shows and the messages
     * the socket receives.
     */
    async function requestPairing() {
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`);
        sockets.push(socket);
        const messages = [];
        socket.on("message", data => messages.push(JSON.parse(data.toString())));
        await once(socket, "open");
        const reply = once(socket, "message");
        const shown = diagnostics.length;
        socket.send(JSON.stringify({ type: "requestPairing", version: 2 }));
        assert.equal(JSON.parse((await reply)[0].toString()).type, "pairingRequested");
        for (let i = 0; i < 100; i++) {
            const match = /Enter this pairing key in Spotfire: ([a-f0-9]{4}-[a-f0-9]{4})/.exec(diagnostics.slice(shown));
            if (match) {
                return { socket, key: match[1], messages };
            }
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error("Relay did not show a pairing key.");
    }

    /** Waits for a condition that the relay meets asynchronously. */
    async function waitFor(condition) {
        for (let i = 0; i < 100 && !condition(); i++) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert.ok(condition());
    }

    /** Sends a key on a socket and returns the relay's reply, or the close code. */
    async function sendKey(socket, key) {
        const reply = Promise.race([
            once(socket, "message").then(([data]) => JSON.parse(data.toString())),
            once(socket, "close").then(([code]) => ({ closed: code }))
        ]);
        socket.send(JSON.stringify({ type: "attach", version: 2, key }));
        return reply;
    }

    async function nextPairingUrl(previous) {
        for (let i = 0; i < 100; i++) {
            const matches = [...diagnostics.matchAll(/Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/#[a-f0-9]{4}-[a-f0-9]{4})/g)];
            const next = matches.at(-1)?.[1];
            if (next && next !== previous.href) {
                connection = new URL(next);
                return connection;
            }
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error("Relay did not issue a new pairing URL.");
    }

    it("discovers capabilities and attaches with a generation", async () => {
        const info = await (await fetch(new URL("/@spotfire/api/info", connection))).json();
        assert.deepEqual(info.capabilities,
            { developmentConnection: 1, modsChanged: 1, mcpRelay: 2, mcpPairingRequest: 1, mcpPairingRemember: 1 });
        const { socket, reply } = await attach(undefined, 2);
        const attached = JSON.parse((await reply)[0].toString());
        assert.deepEqual(Object.keys(attached).sort(), ["generation", "type", "version"]);
        assert.equal(socket.readyState, WebSocket.OPEN);
    });

    it("initializes without a manifest, offers only wait_for_spotfire and no resources, and refuses calls until Spotfire is connected", async () => {
        assert.deepEqual(client.getServerVersion(), { name: "spotfire-mods-dev-server", version: require("../package.json").version });
        assert.equal(client.getServerCapabilities().resources, undefined);
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["wait_for_spotfire"]);
        await assert.rejects(client.callTool({ name: "read_document" }), /No Spotfire analysis is connected/);
        await assert.rejects(client.callTool({ name: "unknown" }), /No Spotfire analysis is connected/);
        assert.match(diagnostics, /No mods in .* yet: Spotfire can connect to pair/);
    });

    it("refuses document tools over a version 1 pairing and passes on Spotfire's errors", async () => {
        const first = await attach();
        await first.reply;
        await assert.rejects(client.callTool({ name: "read_document" }), /relay protocol version 2/);
        const closed = once(first.socket, "close");
        first.socket.close();
        await closed;
        await nextPairingUrl(connection);
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const request = once(socket, "message");
        const failed = assert.rejects(client.callTool({ name: "read_document" }), /backend unavailable/);
        const message = JSON.parse((await request)[0].toString());
        socket.send(JSON.stringify({ type: "error", generation, id: message.id, error: "backend unavailable" }));
        await failed;
    });

    it("routes live discovery and complete MCP tool results after version 2 pairing", async () => {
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
            const response = message.method === "tools/list" ? { tools } : result;
            socket.send(JSON.stringify({
                type: "result", id: message.id, generation: attachment.generation, result: response
            }));
        });
        socket.send(JSON.stringify({ type: "toolsChanged", generation: attachment.generation }));
        assert.deepEqual((await client.listTools()).tools, tools);
        const params = { name: "read_document", arguments: { page: "selected" } };
        assert.deepEqual(await client.callTool(params), result);
        assert.deepEqual(requests.map(request => request.method), ["tools/list", "tools/call"]);
        assert.deepEqual(requests[1].params, params);
        assert.equal(new Set(requests.map(request => request.id)).size, 2);
        socket.close();
        await once(socket, "close");
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["wait_for_spotfire"]);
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

    it("queues parallel calls so Spotfire gets one at a time, and drops a call cancelled while it waits", async () => {
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const received = [];
        socket.on("message", data => received.push(JSON.parse(data.toString())));
        const answer = (request, text) => socket.send(JSON.stringify({
            type: "result", generation, id: request.id, result: { content: [{ type: "text", text }], isError: false }
        }));
        const waitFor = async count => {
            while (received.length < count) {
                await new Promise(resolve => setTimeout(resolve, 10));
            }
        };
        const controller = new AbortController();
        const first = client.callTool({ name: "read_document", arguments: { n: 1 } });
        const second = client.callTool({ name: "read_document", arguments: { n: 2 } });
        const third = assert.rejects(
            client.callTool({ name: "write_document" }, undefined, { signal: controller.signal }), /cancel|abort/i);
        await waitFor(1);
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.equal(received.length, 1, "the second call waits while the first runs");
        controller.abort();
        await third;
        answer(received[0], "one");
        assert.equal((await first).content[0].text, "one");
        await waitFor(2);
        assert.deepEqual(received[1].params.arguments, { n: 2 });
        answer(received[1], "two");
        assert.equal((await second).content[0].text, "two");
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.deepEqual(received.map(r => r.type), ["request", "request"], "the cancelled call never reached Spotfire");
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

    it("correlates ten backend responses and keeps HTTP diagnostics off stdout", async () => {
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const received = new Set();
        socket.on("message", data => {
            const message = JSON.parse(data.toString());
            received.add(message.id);
            socket.send(JSON.stringify({
                type: "result", generation, id: message.id,
                result: { content: [{ type: "text", text: message.id }], isError: false }
            }));
        });
        for (let i = 0; i < 10; i++) {
            const result = await client.callTool({ name: "read_document", arguments: { n: i } });
            assert.ok(received.has(result.content[0].text));
        }
        assert.equal(received.size, 10);
        assert.equal((await fetch(new URL("/@spotfire/api/info", connection))).status, 200);
        assert.equal((await fetch(new URL("/missing-file", connection))).status, 404);
        await client.ping();
        assert.ok(diagnostics.includes("GET /missing-file"), "HTTP diagnostics should be on stderr.");
    });

    it("requires the pairing key without consuming the target slot on rejection", async () => {
        const key = connection.hash.slice(1);
        const wrongKey = (key[0] === "0" ? "1" : "0") + key.slice(1);
        for (const invalidKey of [undefined, "wrong", wrongKey]) {
            const socket = new WebSocket(`ws://${connection.host}/mcp-relay`, { origin: "https://unconfigured.example" });
            sockets.push(socket);
            await once(socket, "open");
            const closed = once(socket, "close");
            socket.send(JSON.stringify({ type: "attach", version: 1, key: invalidKey }));
            assert.equal((await closed)[0], 1008);
        }
        const { reply } = await attach(key, 1, "https://unconfigured.example");
        assert.equal(JSON.parse((await reply)[0].toString()).type, "attached");
    });

    it("prints a short key after a bare # and stops accepting it after five refused pairings", async () => {
        assert.match(connection.hash, /^#[a-f0-9]{4}-[a-f0-9]{4}$/);
        const key = connection.hash.slice(1);
        const wrongKey = (key[0] === "0" ? "1" : "0") + key.slice(1);
        for (let i = 0; i < 5; i++) {
            const socket = new WebSocket(`ws://${connection.host}/mcp-relay`);
            sockets.push(socket);
            await once(socket, "open");
            const closed = once(socket, "close");
            socket.send(JSON.stringify({ type: "attach", version: 1, key: wrongKey }));
            assert.equal((await closed)[0], 1008);
        }
        // The relay logs this after it has closed the socket.
        for (let i = 0; i < 100 && !/refused 5 times/.test(diagnostics); i++) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert.match(diagnostics, /refused 5 times: this pairing URL no longer works/);
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`);
        sockets.push(socket);
        await once(socket, "open");
        const closed = once(socket, "close");
        socket.send(JSON.stringify({ type: "attach", version: 1, key }));
        assert.equal((await closed)[0], 1008, "the right key no longer pairs");
    });

    it("pairs with a key that a socket asks for, and only that socket", async () => {
        const { socket, key, messages } = await requestPairing();
        assert.notEqual(key, connection.hash.slice(1));
        const other = new WebSocket(`ws://${connection.host}/mcp-relay`);
        sockets.push(other);
        await once(other, "open");
        assert.deepEqual(await sendKey(other, key), { closed: 1008 });
        const attached = await sendKey(socket, key);
        assert.equal(attached.type, "attached");
        assert.equal(typeof attached.generation, "string");
        assert.deepEqual(messages.map(message => message.type), ["pairingRequested", "attached"],
            "an agent host without elicitation gets no prompt, so Spotfire gets no code");
    });

    it("lets a socket that asked for a key try again after a wrong key, and closes it after three", async () => {
        const { socket, key } = await requestPairing();
        const wrongKey = (key[0] === "0" ? "1" : "0") + key.slice(1);
        assert.deepEqual(await sendKey(socket, wrongKey), { type: "pairingRefused", remaining: 2 });
        assert.deepEqual(await sendKey(socket, wrongKey), { type: "pairingRefused", remaining: 1 });
        assert.deepEqual(await sendKey(socket, wrongKey), { closed: 1008 });
        const next = await requestPairing();
        assert.equal((await sendKey(next.socket, next.key)).type, "attached");
    });

    it("pairs when the user accepts in the coding agent after comparing a code, which never works as a key", async () => {
        await client.close();
        const prompts = [];
        let answer;
        elicit = request => new Promise(resolve => {
            prompts.push(request.params.message);
            answer = resolve;
        });
        await start(["--allow-changes"], { elicitation: {} });
        const { socket, key, messages } = await requestPairing();
        await waitFor(() => prompts.length && messages.length === 2);
        const { type, code } = messages[1];
        assert.equal(type, "pairingCode");
        assert.match(code, /^\d{4}$/);
        assert.notEqual(code, key);
        assert.equal(prompts.length, 1);
        assert.match(prompts[0], new RegExp(`shows the code ${code}\\.`));
        assert.deepEqual(await sendKey(socket, code), { type: "pairingRefused", remaining: 2 });
        const attached = once(socket, "message");
        answer({ action: "accept", content: {} });
        assert.equal(JSON.parse((await attached)[0].toString()).type, "attached");
    });

    it("keeps a declined request waiting for the key, and withdraws the other prompts when it pairs", async () => {
        await client.close();
        const answers = [];
        const withdrawn = [];
        elicit = (_request, extra) => new Promise(resolve => {
            answers.push(resolve);
            extra.signal.addEventListener("abort", () => withdrawn.push(answers.length));
        });
        await start(["--allow-changes"], { elicitation: {} });
        const declined = await requestPairing();
        await waitFor(() => answers.length === 1 && declined.messages.length === 2);
        answers[0]({ action: "decline" });
        await waitFor(() => /Pairing declined in the coding agent/.test(diagnostics));

        const other = await requestPairing();
        await waitFor(() => answers.length === 2);
        const closed = once(other.socket, "close");
        assert.equal((await sendKey(declined.socket, declined.key)).type, "attached");
        assert.equal((await closed)[0], 1013);
        await waitFor(() => withdrawn.length);
        assert.deepEqual(withdrawn, [2], "the other request's prompt is withdrawn");
    });

    /**
     * A host like VS Code's agent sessions: it shows a prompt only while one of the server's tool calls runs. The user
     * leaves the pairing steps open and accepts the code.
     */
    function promptsOnlyInCalls() {
        const state = { inCall: false, prompts: [], unpromptedWithdrawn: 0, stepsWithdrawn: 0, answerUnprompted: undefined };
        elicit = (request, extra) => {
            state.prompts.push({ inCall: state.inCall, message: request.params.message });
            if (state.inCall && isSteps(request)) {
                return new Promise(() => extra.signal.addEventListener("abort", () => state.stepsWithdrawn++));
            }
            if (state.inCall) {
                return Promise.resolve({ action: "accept", content: {} });
            }
            if (state.answerUnprompted) {
                return Promise.resolve(state.answerUnprompted);
            }
            return new Promise(() => extra.signal.addEventListener("abort", () => state.unpromptedWithdrawn++));
        };
        return state;
    }

    function isSteps(request) {
        return /Tools > Development > Mods development/.test(request.params.message);
    }

    /** @param {number} [seconds] */
    async function waitForSpotfire(state, seconds = 30) {
        state.inCall = true;
        try {
            const result = await client.callTool({ name: "wait_for_spotfire", arguments: { seconds } });
            return result.content[0].text;
        } finally {
            state.inCall = false;
        }
    }

    it("asks inside wait_for_spotfire, where a host that declines unprompted prompts shows it, and returns once paired", async () => {
        await client.close();
        const state = promptsOnlyInCalls();
        state.answerUnprompted = { action: "decline" };
        await start(["--allow-changes"], { elicitation: {} });
        assert.ok((await client.listTools()).tools.some(tool => tool.name === "wait_for_spotfire"));
        const { socket, messages } = await requestPairing();
        await waitFor(() => /Pairing declined in the coding agent/.test(diagnostics));

        const answer = await waitForSpotfire(state);
        assert.match(answer, /Spotfire is connected/);
        assert.deepEqual(state.prompts.map(prompt => prompt.inCall), [false, true], "asked again inside the call after the decline");
        assert.deepEqual(messages.map(message => message.type), ["pairingRequested", "pairingCode", "attached"],
            "Spotfire gets the code once");
        assert.equal(socket.readyState, WebSocket.OPEN);
        assert.match(await waitForSpotfire(state), /Spotfire is connected/, "answers at once once paired");
    });

    it("shows the pairing steps in a waiting call, then replaces them with the code when Spotfire asks to pair", async () => {
        await client.close();
        const state = promptsOnlyInCalls();
        await start(["--allow-changes"], { elicitation: {} });
        const waiting = waitForSpotfire(state);
        await waitFor(() => state.prompts.length === 1);
        const steps = state.prompts[0].message;
        assert.ok(steps.includes(`put http://${connection.host}/ into Development server URL`), steps);
        assert.match(steps, /If Spotfire shows no code, connect to http:\/\/[^ ]+\/#[a-f0-9]{4}-[a-f0-9]{4} instead\./);
        assert.match(steps, /Accept keeps waiting for Spotfire; Decline stops waiting\.$/);
        const { messages } = await requestPairing();
        assert.match(await waiting, /Spotfire is connected/);
        assert.deepEqual(state.prompts.map(prompt => prompt.inCall), [true, true], "asked only inside the call");
        assert.match(state.prompts[1].message, /shows the code \d{4}\./);
        // The relay pings first, so the steps are not request id 0, whose cancellation the MCP SDK ignores.
        assert.equal(state.stepsWithdrawn, 1, "the code prompt replaces the steps");
        assert.equal(messages.at(-1).type, "attached");
    });

    it("ends wait_for_spotfire when the user declines the pairing steps", async () => {
        await client.close();
        const prompts = [];
        elicit = request => {
            prompts.push(request.params.message);
            return Promise.resolve({ action: "decline" });
        };
        await start(["--allow-changes"], { elicitation: {} });
        const result = await client.callTool({ name: "wait_for_spotfire", arguments: { seconds: 30 } });
        assert.match(result.content[0].text, /stopped waiting in the pairing steps/);
        assert.equal(prompts.length, 1);
        assert.ok(isSteps({ params: { message: prompts[0] } }));
    });

    it("gives an agent that can't confirm a pairing steps with a URL whose key pairs", async () => {
        const steps = (await client.callTool({ name: "wait_for_spotfire", arguments: { seconds: 30 } })).content[0].text;
        const url = /`(http:\/\/[^`#]+\/#([a-f0-9]{4}-[a-f0-9]{4}))`/.exec(steps);
        assert.ok(url, steps);
        assert.doesNotMatch(steps, /codes match/);
        const waiting = client.callTool({ name: "wait_for_spotfire", arguments: { seconds: 30 } });
        await new Promise(resolve => setTimeout(resolve, 100));
        const { reply } = await attach(url[2]);
        assert.equal(JSON.parse((await reply)[0].toString()).type, "attached");
        assert.match((await waiting).content[0].text, /Spotfire is connected/);
    });

    it("withdraws an unanswered unprompted prompt when an agent asks inside its call, so the user is asked once", async () => {
        await client.close();
        const state = promptsOnlyInCalls();
        await start(["--allow-changes"], { elicitation: {} });
        await requestPairing();
        await waitFor(() => state.prompts.length === 1);
        assert.match(await waitForSpotfire(state), /Spotfire is connected/);
        assert.deepEqual(state.prompts.map(prompt => prompt.inCall), [false, true]);
        await waitFor(() => state.unpromptedWithdrawn === 1);
    });

    it("stops the time limit while the user is asked, and runs it on when Spotfire withdraws the request", async () => {
        await client.close();
        let inCall = false;
        let asked = 0;
        elicit = (_request, extra) => {
            if (!inCall) {
                return Promise.resolve({ action: "decline" });
            }
            asked++;
            return new Promise(resolve => {
                if (asked === 1) {
                    setTimeout(() => resolve({ action: "accept", content: {} }), 1500);
                }
                extra.signal.addEventListener("abort", () => resolve({ action: "cancel" }));
            });
        };
        await start(["--allow-changes"], { elicitation: {} });
        const declined = () => diagnostics.match(/Pairing declined in the coding agent/g)?.length ?? 0;
        const call = async () => {
            inCall = true;
            try {
                return (await client.callTool({ name: "wait_for_spotfire", arguments: { seconds: 1 } })).content[0].text;
            } finally {
                inCall = false;
            }
        };
        // A request waits before each call, so neither call starts with the pairing steps.
        const slow = await requestPairing();
        await waitFor(() => declined() === 1);
        assert.match(await call(), /Spotfire is connected/, "the user accepted after the 1 second");
        assert.equal(slow.messages.at(-1).type, "attached");

        slow.socket.close();
        await waitFor(() => /Spotfire relay disconnected/.test(diagnostics));
        const withdrawn = await requestPairing();
        await waitFor(() => declined() === 2);
        const started = Date.now();
        const waiting = call();
        await waitFor(() => asked === 2);
        withdrawn.socket.close();
        assert.match(await waiting, /not paired in 1 second/);
        assert.ok(Date.now() - started < 1500, "the time left runs on");
    });

    it("returns from wait_for_spotfire when Spotfire pairs with a key, and when the time is up", async () => {
        const { socket, key } = await requestPairing();
        const timedOut = await client.callTool({ name: "wait_for_spotfire", arguments: { seconds: 1 } });
        assert.match(timedOut.content[0].text, /not paired in 1 second\. A pairing request from Spotfire is still waiting/);

        const waiting = client.callTool({ name: "wait_for_spotfire", arguments: { seconds: 30 } });
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.equal((await sendKey(socket, key)).type, "attached");
        assert.match((await waiting).content[0].text, /Spotfire is connected/);
    });

    it("tells an agent waiting in wait_for_spotfire when the user declines its prompt", async () => {
        await client.close();
        elicit = request => isSteps(request) ? new Promise(() => {}) : Promise.resolve({ action: "decline" });
        await start(["--allow-changes"], { elicitation: {} });
        const waiting = client.callTool({ name: "wait_for_spotfire", arguments: { seconds: 30 } });
        await new Promise(resolve => setTimeout(resolve, 100));
        await requestPairing();
        assert.match((await waiting).content[0].text, /did not accept the pairing.*key in the development server's terminal/);
    });

    /** Opens a relay socket that resumes a remembered pairing, and returns the server's challenge. */
    async function resume() {
        const socket = new WebSocket(`ws://${connection.host}/mcp-relay`);
        sockets.push(socket);
        await once(socket, "open");
        const reply = once(socket, "message");
        socket.send(JSON.stringify({ type: "resume", version: 2 }));
        const challenge = JSON.parse((await reply)[0].toString());
        assert.equal(challenge.type, "challenge");
        return { socket, challenge };
    }

    /** Sends a proof signed with `privateKey`, and returns the relay's reply. */
    async function prove(socket, challenge, keyId, privateKey, origin = `http://${connection.host}`) {
        const text = `spotfire-mods-relay-resume\n${challenge.serverId}\n${challenge.nonce}\n${origin}`;
        const signature = crypto.sign("sha256", Buffer.from(text), { key: privateKey, dsaEncoding: "ieee-p1363" });
        const reply = once(socket, "message");
        socket.send(JSON.stringify({ type: "proof", keyId, origin, signature: signature.toString("base64url") }));
        return JSON.parse((await reply)[0].toString());
    }

    it("pairs again without asking with a key it remembered, also after a restart, and only on its own address", async () => {
        const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
        const keyId = "spotfire-key-1";
        const first = await requestPairing();
        const { generation } = await sendKey(first.socket, first.key);
        const reply = once(first.socket, "message");
        first.socket.send(JSON.stringify({
            type: "remember", generation, keyId, publicKey: publicKey.export({ format: "jwk" }), label: "Spotfire Analyst"
        }));
        assert.deepEqual(JSON.parse((await reply)[0].toString()), { type: "remembered", generation, keyId });
        first.socket.close();
        await waitFor(() => /Spotfire relay disconnected/.test(diagnostics));

        const strange = await resume();
        const other = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
        assert.deepEqual(await prove(strange.socket, strange.challenge, keyId, other.privateKey), { type: "proofRefused" });
        const elsewhere = await resume();
        assert.deepEqual(await prove(elsewhere.socket, elsewhere.challenge, keyId, privateKey, "http://127.0.0.1:1"),
            { type: "proofRefused" }, "a signature for another address doesn't pair");

        await client.close();
        await start();
        const again = await resume();
        assert.equal(again.challenge.serverId, strange.challenge.serverId, "the server keeps its ID");
        assert.equal((await prove(again.socket, again.challenge, keyId, privateKey)).type, "attached");
        assert.match(diagnostics, /paired with the key it was remembered with \(Spotfire Analyst\)/);
    });

    it("lets a socket whose proof was refused ask for a key instead", async () => {
        const { socket, challenge } = await resume();
        const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
        assert.deepEqual(await prove(socket, challenge, "unknown-key", privateKey), { type: "proofRefused" });
        const shown = diagnostics.length;
        const requested = once(socket, "message");
        socket.send(JSON.stringify({ type: "requestPairing", version: 2 }));
        assert.equal(JSON.parse((await requested)[0].toString()).type, "pairingRequested");
        await waitFor(() => /Enter this pairing key in Spotfire: ([a-f0-9]{4}-[a-f0-9]{4})/.test(diagnostics.slice(shown)));
        const key = /Enter this pairing key in Spotfire: ([a-f0-9]{4}-[a-f0-9]{4})/.exec(diagnostics.slice(shown))[1];
        assert.equal((await sendKey(socket, key)).type, "attached");
    });

    it("keeps three requests waiting, closes the oldest for a newer one, and closes the rest when one pairs", async () => {
        const oldest = await requestPairing();
        const replaced = once(oldest.socket, "close");
        const waiting = [await requestPairing(), await requestPairing(), await requestPairing()];
        assert.equal((await replaced)[0], 1008);
        assert.ok(waiting.every(request => request.socket.readyState === WebSocket.OPEN));

        const closed = waiting.slice(0, 2).map(request => once(request.socket, "close"));
        assert.equal((await sendKey(waiting[2].socket, waiting[2].key)).type, "attached");
        assert.deepEqual((await Promise.all(closed)).map(([code]) => code), [1013, 1013]);
    });

    it("refuses to issue a key while an analysis is connected, or more than five a minute", async () => {
        for (let i = 0; i < 5; i++) {
            await requestPairing();
        }
        const flooding = new WebSocket(`ws://${connection.host}/mcp-relay`);
        sockets.push(flooding);
        await once(flooding, "open");
        const refused = once(flooding, "close");
        flooding.send(JSON.stringify({ type: "requestPairing", version: 2 }));
        assert.equal((await refused)[0], 1008);

        const { reply } = await attach(undefined, 2);
        assert.equal(JSON.parse((await reply)[0].toString()).type, "attached");
        const second = new WebSocket(`ws://${connection.host}/mcp-relay`);
        sockets.push(second);
        await once(second, "open");
        const busy = once(second, "close");
        second.send(JSON.stringify({ type: "requestPairing", version: 2 }));
        assert.equal((await busy)[0], 1013);
    });

    it("pairs with the URL key from changing browser origins without origin configuration", async () => {
        for (const origin of ["http://localhost:8016", "http://localhost:9123", "https://spotfire.example.com", "null", null]) {
            const { socket, reply } = await attach(undefined, 2, origin);
            const attached = JSON.parse((await reply)[0].toString());
            assert.equal(attached.type, "attached");
            assert.equal(typeof attached.generation, "string");
            const closed = once(socket, "close");
            socket.close();
            await closed;
            await nextPairingUrl(connection);
        }
    });

    it("offers only reading and mod tools by default, and refuses a changing tool even unlisted", async () => {
        await client.close();
        await start([]);
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const tool = (name, readOnlyHint) => ({
            name, description: name, inputSchema: { type: "object", properties: {} },
            annotations: { readOnlyHint, destructiveHint: !readOnlyHint }
        });
        const tools = [tool("read_document", true), tool("write_document", false), tool("run_verification", false)];
        const requests = [];
        socket.on("message", data => {
            const message = JSON.parse(data.toString());
            requests.push(message);
            const result = message.method === "tools/list" ? { tools } : { content: [{ type: "text", text: "done" }], isError: false };
            socket.send(JSON.stringify({ type: "result", generation, id: message.id, result }));
        });
        // As a script that attached by itself would: a call without listing the tools first.
        await assert.rejects(client.callTool({ name: "write_document" }), /changes the open analysis.*--allow-changes/);
        assert.deepEqual(requests.map(request => request.method), ["tools/list"], "the call never reached Spotfire");
        assert.deepEqual((await client.listTools()).tools.map(t => t.name), ["read_document", "run_verification"]);
        assert.equal((await client.callTool({ name: "run_verification", arguments: {} })).content[0].text, "done");
        assert.match(diagnostics, /tools that change the open analysis are not offered/);
        assert.match(diagnostics, /Refused Spotfire tool write_document/);
    });

    it("offers and logs the changing tools with --allow-changes", async () => {
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const tools = [{
            name: "write_document", description: "w", inputSchema: { type: "object", properties: {} },
            annotations: { readOnlyHint: false, destructiveHint: true }
        }];
        socket.on("message", data => {
            const message = JSON.parse(data.toString());
            const result = message.method === "tools/list" ? { tools } : { content: [], isError: false };
            socket.send(JSON.stringify({ type: "result", generation, id: message.id, result }));
        });
        assert.ok((await client.listTools()).tools.some(t => t.name === "write_document"));
        await client.callTool({ name: "write_document", arguments: {} });
        assert.match(diagnostics, /Spotfire tool write_document called: it changes the open analysis/);
    });

    /**
     * A Spotfire with the undo tools: get_undo_state returns a new state each time, undo_to_state answers with
     * `undoResult` (its state argument is recorded), anything else succeeds.
     */
    async function spotfireWithUndo(undoResult = state => ({
        content: [{ type: "text", text: "The analysis is back as it was." }],
        structuredContent: { undone: true, undoState: state, notUndone: [] }, isError: false
    })) {
        const { socket, reply } = await attach(undefined, 2);
        const { generation } = JSON.parse((await reply)[0].toString());
        const tool = (name, readOnlyHint) => ({
            name, description: name, inputSchema: { type: "object", properties: {} },
            annotations: { readOnlyHint, destructiveHint: !readOnlyHint }
        });
        const tools = [tool("read_document", true), tool("write_document", false), tool("ask_spotfire", false),
            tool("get_undo_state", true), tool("undo_to_state", false)];
        const calls = [];
        let states = 0;
        socket.on("message", data => {
            const message = JSON.parse(data.toString());
            const name = message.params?.name;
            if (message.method === "tools/call") {
                calls.push({ name, arguments: message.params.arguments });
            }
            const result = message.method === "tools/list" ? { tools }
                : name === "get_undo_state" ? { content: [{ type: "text", text: `s${++states}` }], structuredContent: { undoState: `s${states}` }, isError: false }
                    : name === "undo_to_state" ? undoResult(message.params.arguments.state)
                        : { content: [{ type: "text", text: `${name} done` }], isError: false };
            socket.send(JSON.stringify({ type: "result", generation, id: message.id, result }));
        });
        return { calls };
    }

    it("runs ask_spotfire as a test: notes the undo state, leaves the changes for inspection, and undoes them at end_test", async () => {
        await client.close();
        await start([]);
        const { calls } = await spotfireWithUndo();
        const listed = (await client.listTools()).tools;
        assert.deepEqual(listed.map(t => t.name), ["read_document", "ask_spotfire", "get_undo_state", "end_test"]);
        assert.match(listed.find(t => t.name === "ask_spotfire").description, /each call is a test/);

        const asked = await client.callTool({ name: "ask_spotfire", arguments: { message: "Add a chart" } });
        assert.equal(asked.content[0].text, "ask_spotfire done");
        assert.match(asked.content.at(-1).text, /until you call end_test/);
        assert.deepEqual(calls.map(c => c.name), ["get_undo_state", "ask_spotfire"]);
        assert.match(diagnostics, /Test opened by ask_spotfire/);
        // Inspecting is fine; changing the analysis otherwise is still refused during the test.
        await client.callTool({ name: "read_document", arguments: {} });
        await assert.rejects(client.callTool({ name: "write_document", arguments: {} }), /--allow-changes/);

        const ended = await client.callTool({ name: "end_test", arguments: {} });
        assert.equal(ended.isError, false);
        assert.deepEqual(ended.structuredContent, { undone: true, notUndone: [] });
        assert.deepEqual(calls.at(-1), { name: "undo_to_state", arguments: { state: "s1" } });
        assert.match(diagnostics, /Test ended \(the agent ended it\): its changes are undone\./);
        assert.equal((await client.callTool({ name: "end_test", arguments: {} })).content[0].text, "No test is open.");
    });

    it("ends an open test before the next ask_spotfire, after the time limit, and reports what undo can't take back", async () => {
        await client.close();
        await start(["--test-minutes", "0.01"]);
        const { calls } = await spotfireWithUndo(state => ({
            content: [{ type: "text", text: "back, except saving a skill" }],
            structuredContent: { undone: true, undoState: state, notUndone: ["ask_spotfire: save_skill"] }, isError: false
        }));
        await client.callTool({ name: "ask_spotfire", arguments: { message: "first" } });
        await client.callTool({ name: "ask_spotfire", arguments: { message: "second" } });
        assert.deepEqual(calls.map(c => c.name),
            ["get_undo_state", "ask_spotfire", "undo_to_state", "get_undo_state", "ask_spotfire"]);
        assert.match(diagnostics, /Test ended \(a new ask_spotfire started\): its changes are undone, except: ask_spotfire: save_skill\./);
        // 0.01 minutes: the second test ends by itself.
        for (let i = 0; i < 100 && !/minutes passed/.test(diagnostics); i++) {
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        assert.match(diagnostics, /Test ended \(0\.01 minutes passed\)/);
        assert.deepEqual(calls.at(-1), { name: "undo_to_state", arguments: { state: "s2" } });
    });

    it("reports a test whose changes Spotfire refuses to undo, and doesn't send the next ask_spotfire", async () => {
        await client.close();
        await start([]);
        const { calls } = await spotfireWithUndo(() => ({
            content: [{ type: "text", text: "Something other than this connection has changed the analysis." }], isError: true
        }));
        await client.callTool({ name: "ask_spotfire", arguments: { message: "first" } });
        await assert.rejects(client.callTool({ name: "ask_spotfire", arguments: { message: "second" } }),
            /could not be undone, so ask_spotfire was not sent.*Ask the user/);
        assert.equal(calls.filter(c => c.name === "ask_spotfire").length, 1);
        assert.match(diagnostics, /its changes could not be undone: Something other than this connection/);
    });

    it("keeps ask_spotfire as it is with --allow-changes", async () => {
        const { calls } = await spotfireWithUndo();
        const listed = (await client.listTools()).tools.map(t => t.name);
        assert.ok(listed.includes("undo_to_state") && !listed.includes("end_test"));
        await client.callTool({ name: "ask_spotfire", arguments: { message: "keep it" } });
        assert.deepEqual(calls.map(c => c.name), ["ask_spotfire"]);
    });

    it("ends an open test when its client disconnects and the server stops", async () => {
        await client.close();
        await start([]);
        const { calls } = await spotfireWithUndo();
        await client.callTool({ name: "ask_spotfire", arguments: { message: "first" } });
        await client.close();
        for (let i = 0; i < 100 && !calls.some(c => c.name === "undo_to_state"); i++) {
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        assert.deepEqual(calls.at(-1), { name: "undo_to_state", arguments: { state: "s1" } });
        client = undefined;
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
        const { socket, reply } = await attach(undefined, 2);
        await reply;
        const sent = once(socket, "message");
        const result = assert.rejects(client.callTool({ name: "write_document" }), /disconnected.*unknown/);
        await sent;
        const previous = connection;
        socket.close();
        await result;
        await nextPairingUrl(previous);
        const next = await attach(undefined, 2);
        const { generation } = JSON.parse((await next.reply)[0].toString());
        const received = [];
        next.socket.on("message", data => {
            const message = JSON.parse(data.toString());
            received.push(message);
            next.socket.send(JSON.stringify({
                type: "result", generation, id: message.id,
                result: { content: [{ type: "text", text: message.id }], isError: false }
            }));
        });
        const answered = await client.callTool({ name: "read_document" });
        assert.deepEqual(received.map(message => message.params.name), ["read_document"]);
        assert.equal(answered.content[0].text, received[0].id);
    });

    it("times out a silent backend and rejects a second analysis", async () => {
        const first = await attach(undefined, 2);
        await first.reply;
        const second = new WebSocket(`ws://${connection.host}/mcp-relay`, { origin: "http://localhost" });
        sockets.push(second);
        await once(second, "open");
        const closed = once(second, "close");
        second.send(JSON.stringify({ type: "attach", version: 1, key: connection.hash.slice(1) }));
        assert.equal((await closed)[0], 1008);
        await assert.rejects(client.callTool({ name: "read_document" }), /timed out/);
    });

    it("rejects a used key after disconnect and accepts the newly issued key", async () => {
        const previous = connection;
        const first = await attach();
        await first.reply;
        const closed = once(first.socket, "close");
        first.socket.close();
        await closed;
        await nextPairingUrl(previous);
        const replay = new WebSocket(`ws://${connection.host}/mcp-relay`);
        sockets.push(replay);
        await once(replay, "open");
        const refused = once(replay, "close");
        replay.send(JSON.stringify({ type: "attach", version: 2, key: previous.hash.slice(1) }));
        assert.equal((await refused)[0], 1008);
        const next = await attach(undefined, 2);
        assert.equal(JSON.parse((await next.reply)[0].toString()).type, "attached");
    });
});
