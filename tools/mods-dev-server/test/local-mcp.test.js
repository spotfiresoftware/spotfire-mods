/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const { WebSocket } = require("ws");

describe("development MCP connection", function () {
    this.timeout(15000);
    let temp;
    let root;
    let server;
    let client;
    let browser;
    let env;
    let url;
    let diagnostics;

    beforeEach(async () => {
        temp = await fs.mkdtemp(path.join(os.tmpdir(), "spotfire-dev-test-"));
        root = path.join(temp, "project");
        await fs.mkdir(root);
        const clock = path.join(temp, "clock.js");
        await fs.writeFile(clock, `
            const now = Date.now;
            let offset = 0;
            Date.now = () => now() + offset;
            process.on("message", message => {
                if (message === "advance-clock") {
                    offset += 301000;
                    process.stderr.write("Clock advanced\\n");
                }
            });
        `);
        env = { ...process.env, HOME: temp, USERPROFILE: temp };
        server = spawn(process.execPath, ["--require", clock, path.resolve("mcp.js"), "--dev", "--root", root, "--port", "0"], {
            env, stdio: ["ignore", "ignore", "pipe", "ipc"]
        });
        diagnostics = "";
        url = await new Promise((resolve, reject) => {
            server.stderr.on("data", chunk => {
                diagnostics += chunk;
                const match = /Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/#key=[a-f0-9]+)/.exec(diagnostics);
                if (match) {
                    resolve(new URL(match[1]));
                }
            });
            server.once("exit", code => reject(new Error(`Development server exited ${code}: ${diagnostics}`)));
        });
    });

    afterEach(async () => {
        browser?.terminate();
        await client?.close();
        if (server && server.exitCode === null && server.signalCode === null) {
            const exited = once(server, "exit");
            server.send("stop");
            await exited;
        }
        await fs.rm(temp, { recursive: true, force: true });
    });

    async function connect() {
        const transport = new StdioClientTransport({
            command: process.execPath,
            args: [path.resolve("mcp.js"), "--attach", "--root", root],
            env,
            stderr: "pipe"
        });
        client = new Client({ name: "development-test", version: "1" });
        await client.connect(transport);
    }

    async function waitForOutput(pattern) {
        for (let i = 0; i < 100; i++) {
            if (pattern.test(diagnostics)) {
                return;
            }
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error("Expected relay output was not received.");
    }

    it("serves one paired analysis to a reconnecting MCP client", async () => {
        await connect();
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["relay_probe"]);
        browser = new WebSocket(`ws://${url.host}/mcp-relay`);
        await once(browser, "open");
        const attached = once(browser, "message");
        browser.send(JSON.stringify({ type: "attach", version: 1, key: url.hash.slice(5) }));
        await attached;
        await client.close();
        await connect();
        const incoming = once(browser, "message");
        const result = client.callTool({ name: "relay_probe" });
        const request = JSON.parse((await incoming)[0].toString());
        browser.send(JSON.stringify({
            type: "result",
            id: request.id,
            result: { nonce: request.id, clientType: "test", documentViewId: "view", receivedAt: "now" }
        }));
        assert.match((await result).content[0].text, /"documentViewId":"view"/);
    });

    it("rejects local connections without the private token", async () => {
        const files = await fs.readdir(path.join(temp, ".spotfire-mods-relay"));
        assert.equal(files.length, 1);
        const state = JSON.parse(await fs.readFile(path.join(temp, ".spotfire-mods-relay", files[0]), "utf8"));
        const socket = net.createConnection({ host: "127.0.0.1", port: state.port });
        await once(socket, "connect");
        socket.write(`${"0".repeat(64)}\n`);
        await once(socket, "close");
        await connect();
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["relay_probe"]);
    });

    it("removes its connection state when stopped", async () => {
        const exited = once(server, "exit");
        server.send("stop");
        await exited;
        assert.deepEqual(await fs.readdir(path.join(temp, ".spotfire-mods-relay")), []);
    });

    it("ignores state left by a process that no longer exists", async () => {
        const directory = path.join(temp, ".spotfire-mods-relay");
        const [name] = await fs.readdir(directory);
        await fs.writeFile(path.join(directory, name.replace(/-\d+\.json$/, "-2147483647.json")), "{}");
        await connect();
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["relay_probe"]);
    });

    it("refuses a second server for the same project", async () => {
        const duplicate = spawn(process.execPath, [path.resolve("mcp.js"), "--dev", "--root", root, "--port", "0"], {
            env, stdio: ["ignore", "ignore", "pipe"]
        });
        let output = "";
        duplicate.stderr.on("data", chunk => { output += chunk; });
        const [code] = await once(duplicate, "exit");
        assert.notEqual(code, 0);
        assert.match(output, /already running/);
        await connect();
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["relay_probe"]);
    });

    it("expires unused keys and replaces them on request", async () => {
        server.send("advance-clock");
        await waitForOutput(/Clock advanced/);
        browser = new WebSocket(`ws://${url.host}/mcp-relay`);
        await once(browser, "open");
        const refused = once(browser, "close");
        browser.send(JSON.stringify({ type: "attach", version: 2, key: url.hash.slice(5) }));
        assert.equal((await refused)[0], 1008);

        server.send("renew-pairing");
        for (let i = 0; i < 100; i++) {
            const matches = [...diagnostics.matchAll(/Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/#key=[a-f0-9]+)/g)];
            if (matches.length > 1) {
                url = new URL(matches.at(-1)[1]);
                break;
            }
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert.ok(diagnostics.match(/Connect Spotfire to/g).length > 1, "A new URL must be printed.");
        browser = new WebSocket(`ws://${url.host}/mcp-relay`);
        await once(browser, "open");
        const attached = once(browser, "message");
        browser.send(JSON.stringify({ type: "attach", version: 2, key: url.hash.slice(5) }));
        assert.equal(JSON.parse((await attached)[0].toString()).type, "attached");
    });

    it("replaces the URL when R is pressed in the development terminal", async () => {
        const project = path.join(temp, "interactive-project");
        await fs.mkdir(project);
        const terminal = path.join(temp, "terminal.js");
        await fs.writeFile(terminal, `
            const { EventEmitter } = require("node:events");
            require("node:child_process").spawn = () => {
                const child = new EventEmitter();
                child.exitCode = null;
                child.signalCode = null;
                child.connected = true;
                child.send = message => process.stderr.write("sent:" + message + "\\n");
                child.kill = () => {};
                return child;
            };
            process.stdin.isTTY = true;
            process.stdin.setRawMode = value => {
                if (value) process.stderr.write("terminal ready\\n");
            };
        `);
        const dev = spawn(process.execPath, ["--require", terminal, path.resolve("dev.js")], {
            cwd: project, env, stdio: ["pipe", "pipe", "pipe", "ipc"]
        });
        let output = "";
        dev.stdout.on("data", chunk => { output += chunk; });
        dev.stderr.on("data", chunk => { output += chunk; });
        try {
            for (let i = 0; i < 200 && !output.includes("terminal ready"); i++) {
                await new Promise(resolve => setTimeout(resolve, 10));
            }
            assert.match(output, /terminal ready/);
            dev.stdin.write("r");
            for (let i = 0; i < 200 && !output.includes("sent:renew-pairing"); i++) {
                await new Promise(resolve => setTimeout(resolve, 10));
            }
            assert.match(output, /sent:renew-pairing/);
        } finally {
            if (dev.exitCode === null && dev.signalCode === null) {
                const exited = once(dev, "exit");
                dev.send("stop");
                await exited;
            }
        }
    });
});
