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

    beforeEach(async () => {
        temp = await fs.mkdtemp(path.join(os.tmpdir(), "spotfire-dev-test-"));
        root = path.join(temp, "project");
        await fs.mkdir(root);
        env = { ...process.env, HOME: temp, USERPROFILE: temp };
        server = spawn(process.execPath, [path.resolve("mcp.js"), "--dev", "--root", root, "--port", "0"], {
            env, stdio: ["ignore", "ignore", "pipe", "ipc"]
        });
        url = await new Promise((resolve, reject) => {
            let output = "";
            server.stderr.on("data", chunk => {
                output += chunk;
                const match = /Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/#key=[a-f0-9]+)/.exec(output);
                if (match) {
                    resolve(new URL(match[1]));
                }
            });
            server.once("exit", code => reject(new Error(`Development server exited ${code}: ${output}`)));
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
});
