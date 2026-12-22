/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const { ElicitRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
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
        env = { ...process.env, HOME: temp, USERPROFILE: temp, SPOTFIRE_MODS_NO_CLIPBOARD: "1" };
        ({ child: server, url } = await startServer(root, clock));
    });

    /**
     * @param {string} project
     * @param {string} [preload]
     * @returns {Promise<{child: import("node:child_process").ChildProcess, url: URL}>}
     */
    async function startServer(project, preload) {
        const child = spawn(process.execPath, [...(preload ? ["--require", preload] : []), path.resolve("mcp.js"), "--dev", "--root", project, "--port", "0"], {
            env, stdio: ["ignore", "ignore", "pipe", "ipc"]
        });
        diagnostics = "";
        const url = await new Promise((resolve, reject) => {
            child.stderr.on("data", chunk => {
                diagnostics += chunk;
                const match = /Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/#[a-f0-9]{4}-[a-f0-9]{4})/.exec(diagnostics);
                if (match) {
                    resolve(new URL(match[1]));
                }
            });
            child.once("exit", code => reject(new Error(`Development server exited ${code}: ${diagnostics}`)));
        });
        return { child, url };
    }

    /** @param {import("node:child_process").ChildProcess} child */
    async function stopServer(child) {
        if (child.exitCode === null && child.signalCode === null) {
            const exited = once(child, "exit");
            if (child.connected) {
                child.send("stop");
            } else {
                child.kill();
            }
            await exited;
        }
    }

    /** The state file name prefix for a project, as the relay computes it. */
    async function statePrefix(project) {
        let real = await fs.realpath(project);
        if (process.platform === "win32") {
            real = real.toLowerCase();
        }
        return path.join(temp, ".spotfire-mods-relay", crypto.createHash("sha256").update(real).digest("hex"));
    }

    /** @param {string[]} args */
    async function run(...args) {
        const timeout = 20000;
        const child = spawn(process.execPath, [path.resolve("mcp.js"), ...args, "--root", root], {
            env, stdio: ["ignore", "pipe", "pipe"], timeout
        });
        let output = "";
        child.stdout.on("data", chunk => { output += chunk; });
        child.stderr.on("data", chunk => { output += chunk; });
        const [code, signal] = await once(child, "close");
        if (signal) {
            throw new Error(`${args.join(" ")} terminated with ${signal} (timeout: ${timeout} ms): ${output}`);
        }
        return { code, output };
    }

    afterEach(async () => {
        browser?.terminate();
        await client?.close();
        if (server) {
            await stopServer(server);
        }
        await fs.rm(temp, { recursive: true, force: true });
    });

    /** @param {RegExp} [expected] what a document tool call gets once the adapter has attached */
    async function connect(expected) {
        const transport = new StdioClientTransport({
            command: process.execPath,
            args: [path.resolve("mcp.js"), "--attach", "--root", root],
            env,
            stderr: "pipe"
        });
        client = new Client({ name: "development-test", version: "1" });
        await client.connect(transport);
        await waitForRelay(expected);
    }

    const noAnalysis = /No Spotfire analysis is connected/;
    const noServer = /No development server is running/;

    /**
     * The adapter answers at once, refusing tool calls itself until it has attached to the development server, which
     * then refuses them as long as no Spotfire is paired.
     */
    async function waitForRelay(expected = noAnalysis) {
        let message;
        for (let i = 0; i < 100; i++) {
            message = await client.callTool({ name: "read_document" }).then(result => result.content[0].text, error => error.message);
            if (expected.test(message)) {
                return;
            }
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        assert.match(message, expected);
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

    it("asks an agent that connects while Spotfire waits to confirm the pairing", async () => {
        browser = new WebSocket(`ws://${url.host}/mcp-relay`);
        const messages = [];
        browser.on("message", data => messages.push(JSON.parse(data.toString())));
        await once(browser, "open");
        browser.send(JSON.stringify({ type: "requestPairing", versions: [1] }));
        await waitForOutput(/Enter this pairing key in Spotfire/);

        const prompts = [];
        client = new Client({ name: "development-test", version: "1" }, { capabilities: { elicitation: {} } });
        client.setRequestHandler(ElicitRequestSchema, request => {
            prompts.push(request.params.message);
            return { action: "accept", content: {} };
        });
        await client.connect(new StdioClientTransport({
            command: process.execPath,
            args: [path.resolve("mcp.js"), "--attach", "--root", root],
            env,
            stderr: "pipe"
        }));
        for (let i = 0; i < 100 && messages.length < 3; i++) {
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        assert.deepEqual(messages.map(message => message.type), ["pairingRequested", "pairingCode", "attached"]);
        assert.equal(prompts.length, 1);
        assert.match(prompts[0], new RegExp(`shows the code ${messages[1].code}\\.`));
    });

    it("serves one paired analysis to a reconnecting MCP client", async () => {
        await connect();
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["wait_for_spotfire"]);
        browser = new WebSocket(`ws://${url.host}/mcp-relay`);
        await once(browser, "open");
        const paired = once(browser, "message");
        browser.send(JSON.stringify({ type: "attach", versions: [1], key: url.hash.slice(1) }));
        const { generation } = JSON.parse((await paired)[0].toString());
        const tools = [{
            name: "read_document", description: "Read this view", inputSchema: { type: "object", properties: {} },
            annotations: { readOnlyHint: true, destructiveHint: false }
        }];
        browser.on("message", data => {
            const request = JSON.parse(data.toString());
            const result = request.method === "tools/list" ? { tools }
                : { content: [{ type: "text", text: "view" }], isError: false };
            browser.send(JSON.stringify({ type: "result", generation, id: request.id, result }));
        });
        await client.close();
        await connect(/^view$/);
        assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["read_document"]);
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
    });

    it("refuses a second server for the same project, says where the first runs, and exits", async () => {
        // With an IPC channel, as under dev.js: the channel used to keep a failed relay alive.
        const duplicate = spawn(process.execPath, [path.resolve("mcp.js"), "--dev", "--root", root, "--port", "0"], {
            env, stdio: ["ignore", "ignore", "pipe", "ipc"]
        });
        let output = "";
        duplicate.stderr.on("data", chunk => { output += chunk; });
        const [code] = await once(duplicate, "exit");
        assert.notEqual(code, 0);
        assert.match(output, /already running for this project \(PID \d+, http:\/\/127\.0\.0\.1:\d+\/\)/);
        assert.match(output, /npm run dev:stop/);
        assert.doesNotMatch(output, /Serving|Connect Spotfire/);
        await connect();
    });

    it("serves on the preferred port when it is free, and on another when it is taken", async () => {
        const probe = net.createServer();
        await new Promise(resolve => probe.listen(0, "127.0.0.1", resolve));
        const preferred = probe.address().port;
        await new Promise(resolve => probe.close(resolve));
        const serve = async project => {
            await fs.mkdir(project, { recursive: true });
            const child = spawn(process.execPath, [path.resolve("mcp.js"), "--dev", "--root", project], {
                env: { ...env, SPOTFIRE_MODS_DEV_PORT: String(preferred) }, stdio: ["ignore", "ignore", "pipe", "ipc"]
            });
            let output = "";
            const url = await new Promise((resolve, reject) => {
                child.stderr.on("data", chunk => {
                    output += chunk;
                    const match = /Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/)#/.exec(output);
                    if (match) {
                        resolve(new URL(match[1]));
                    }
                });
                child.once("exit", code => reject(new Error(`Development server exited ${code}: ${output}`)));
            });
            return { child, url };
        };
        const first = await serve(path.join(temp, "preferred-a"));
        try {
            assert.equal(Number(first.url.port), preferred);
            const second = await serve(path.join(temp, "preferred-b"));
            try {
                assert.notEqual(Number(second.url.port), preferred);
            } finally {
                await stopServer(second.child);
            }
        } finally {
            await stopServer(first.child);
        }
    });

    it("treats state whose PID now belongs to another process as stale", async () => {
        const project = path.join(temp, "reused-pid");
        await fs.mkdir(project);
        const closed = net.createServer();
        await new Promise(resolve => closed.listen(0, "127.0.0.1", resolve));
        const { port } = closed.address();
        await new Promise(resolve => closed.close(resolve));
        // This test process is alive, but it is not a relay and nothing listens on the port.
        const stale = `${await statePrefix(project)}-${process.pid}.json`;
        await fs.writeFile(stale, JSON.stringify({ pid: process.pid, port, token: "a".repeat(64) }));
        const second = await startServer(project);
        try {
            await assert.rejects(fs.access(stale));
        } finally {
            await stopServer(second.child);
        }
    });

    it("removes an unreadable state file once it is too old to be mid-write", async () => {
        const project = path.join(temp, "unreadable-state");
        await fs.mkdir(project);
        const stale = `${await statePrefix(project)}-${process.pid}.json`;
        await fs.writeFile(stale, "");
        const old = new Date(Date.now() - 60000);
        await fs.utimes(stale, old, old);
        const second = await startServer(project);
        try {
            await assert.rejects(fs.access(stale));
        } finally {
            await stopServer(second.child);
        }
    });

    it("keeps the MCP client connected while the development server restarts", async () => {
        await connect();
        await stopServer(server);
        await waitForRelay(noServer);
        assert.deepEqual((await client.listTools()).tools, []);
        ({ child: server, url } = await startServer(root));
        await waitForRelay();
    });

    it("waits for a development server that starts after the MCP client", async () => {
        await stopServer(server);
        const transport = new StdioClientTransport({
            command: process.execPath,
            args: [path.resolve("mcp.js"), "--attach", "--root", root],
            env,
            stderr: "pipe"
        });
        client = new Client({ name: "development-test", version: "1" });
        await client.connect(transport);
        assert.deepEqual((await client.listTools()).tools, []);
        await assert.rejects(client.callTool({ name: "read_document" }), noServer);
        ({ child: server, url } = await startServer(root));
        await waitForRelay();
    });

    it("reports status, pairs and stops from another terminal", async function () {
        this.timeout(60000);
        await fs.mkdir(path.join(root, "my-mod"));
        await fs.writeFile(path.join(root, "my-mod", "mod-manifest.json"), "{}");
        const status = await run("--status");
        assert.equal(status.code, 0);
        assert.match(status.output, /Server: +http:\/\/127\.0\.0\.1:\d+\//);
        assert.match(status.output, /Mods: +http:\/\/127\.0\.0\.1:\d+\/my-mod\/\n/);
        assert.match(status.output, /Spotfire: not connected; pairing URL valid/);

        const pair = await run("--pair");
        assert.equal(pair.code, 0);
        const paired = new URL(/Connect Spotfire to (\S+)/.exec(pair.output)[1]);
        assert.notEqual(paired.hash, url.hash);
        browser = new WebSocket(`ws://${paired.host}/mcp-relay`);
        await once(browser, "open");
        const attached = once(browser, "message");
        browser.send(JSON.stringify({ type: "attach", versions: [1], key: paired.hash.slice(1) }));
        assert.equal(JSON.parse((await attached)[0].toString()).type, "attached");
        assert.match((await run("--status")).output, /Spotfire: connected/);
        assert.equal((await run("--pair")).code, 1);

        const exited = once(server, "exit");
        const stop = await run("--stop");
        assert.equal(stop.code, 0);
        assert.match(stop.output, /Stopped the development server/);
        await exited;
        assert.deepEqual(await fs.readdir(path.join(temp, ".spotfire-mods-relay")), []);
        assert.equal((await run("--status")).code, 1);
    });

    it("stops from another terminal while a mod view holds its live reload and a request open", async function () {
        this.timeout(20000);
        const reload = new WebSocket(`ws://${url.host}/live-reload`);
        await once(reload, "open");
        // A request whose headers never finish keeps an HTTP connection open, as a browser's can.
        const held = net.createConnection({ host: "127.0.0.1", port: Number(url.port) });
        await once(held, "connect");
        held.write("GET /mod-manifest.json HTTP/1.1\r\nHost: 127.0.0.1\r\n");
        held.on("error", () => {});
        const exited = once(server, "exit");
        assert.equal((await run("--stop")).code, 0);
        const result = await Promise.race([exited.then(() => "exited"), new Promise(resolve => setTimeout(resolve, 10000, "still running"))]);
        held.destroy();
        reload.terminate();
        assert.equal(result, "exited");
    });

    it("removes its connection state when its terminal closes", async function () {
        if (process.platform === "win32") {
            this.skip(); // Windows raises SIGHUP when the console closes, but cannot send it.
        }
        const exited = once(server, "exit");
        server.kill("SIGHUP");
        await exited;
        assert.deepEqual(await fs.readdir(path.join(temp, ".spotfire-mods-relay")), []);
    });

    it("expires unused keys and replaces them on request", async () => {
        server.send("advance-clock");
        await waitForOutput(/Clock advanced/);
        browser = new WebSocket(`ws://${url.host}/mcp-relay`);
        await once(browser, "open");
        const refused = once(browser, "close");
        browser.send(JSON.stringify({ type: "attach", versions: [1], key: url.hash.slice(1) }));
        assert.equal((await refused)[0], 1008);

        server.send("renew-pairing");
        for (let i = 0; i < 100; i++) {
            const matches = [...diagnostics.matchAll(/Connect Spotfire to (http:\/\/127\.0\.0\.1:\d+\/#[a-f0-9]{4}-[a-f0-9]{4})/g)];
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
        browser.send(JSON.stringify({ type: "attach", versions: [1], key: url.hash.slice(1) }));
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

    it("stops the whole development session when the relay is asked to stop", async () => {
        const project = path.join(temp, "stop-project");
        await fs.mkdir(project);
        await fs.writeFile(path.join(project, "mod-manifest.json"), "{}");
        const fake = path.join(temp, "fake-children.js");
        await fs.writeFile(fake, `
            const { EventEmitter } = require("node:events");
            let count = 0;
            require("node:child_process").spawn = (_command, args) => {
                const child = new EventEmitter();
                const index = count++;
                child.exitCode = null;
                child.signalCode = null;
                child.connected = true;
                child.send = message => {
                    process.stderr.write("sent " + index + ":" + message + "\\n");
                    if (message === "stop") setImmediate(() => { child.exitCode = 0; child.emit("exit", 0, null); });
                };
                child.kill = () => {
                    process.stderr.write("killed " + index + "\\n");
                    setImmediate(() => { child.exitCode = 0; child.emit("exit", 0, null); });
                };
                if (index === 0) setTimeout(() => child.emit("message", "stop-request"), 100);
                return child;
            };
        `);
        const dev = spawn(process.execPath, ["--require", fake, path.resolve("dev.js")], {
            cwd: project, env, stdio: ["ignore", "pipe", "pipe"]
        });
        let output = "";
        dev.stdout.on("data", chunk => { output += chunk; });
        dev.stderr.on("data", chunk => { output += chunk; });
        const [code] = await once(dev, "exit");
        assert.equal(code, 0, output);
        assert.match(output, /sent 0:stop/);
        assert.match(output, /killed 1/);
        assert.doesNotMatch(output, /stopped unexpectedly/);
    });

    it("builds and type-checks each mod of a workspace in its folder, with its folder before each line", async () => {
        const project = path.join(temp, "workspace");
        for (const mod of ["a", path.join("mods", "b")]) {
            await fs.mkdir(path.join(project, mod), { recursive: true });
            await fs.writeFile(path.join(project, mod, "mod-manifest.json"), "{}");
            await fs.writeFile(path.join(project, mod, "env.d.ts"), "");
        }
        const fake = path.join(temp, "fake-watchers.js");
        await fs.writeFile(fake, `
            const { EventEmitter } = require("node:events");
            const { PassThrough } = require("node:stream");
            const path = require("node:path");
            require("node:child_process").spawn = (_command, args, options) => {
                const child = new EventEmitter();
                child.exitCode = null;
                child.signalCode = null;
                child.connected = true;
                child.stdout = new PassThrough();
                child.stderr = new PassThrough();
                const exit = () => setImmediate(() => { child.exitCode = 0; child.emit("exit", 0, null); });
                child.send = message => message === "stop" && exit();
                child.kill = exit;
                const script = path.basename(args[0]);
                process.stderr.write("started " + script + " in " + path.relative(process.cwd(), options.cwd || ".") + "\\n");
                if (script === "index.js") setImmediate(() => child.stdout.write("Build succeeded!\\n"));
                return child;
            };
        `);
        const dev = spawn(process.execPath, ["--require", fake, path.resolve("dev.js")], {
            cwd: project, env, stdio: ["ignore", "pipe", "pipe", "ipc"]
        });
        let output = "";
        dev.stdout.on("data", chunk => { output += chunk; });
        dev.stderr.on("data", chunk => { output += chunk; });
        try {
            for (let i = 0; i < 300 && (output.match(/started tsc/g) || []).length < 2; i++) {
                await new Promise(resolve => setTimeout(resolve, 10));
            }
        } finally {
            const exited = once(dev, "exit");
            dev.send("stop");
            await exited;
        }
        assert.match(output, /started mcp\.js in \n/);
        for (const mod of ["a", path.join("mods", "b")]) {
            assert.ok(output.includes(`started index.js in ${mod}\n`), output);
            assert.ok(output.includes(`started tsc in ${mod}\n`), output);
        }
        assert.match(output, /\[a\] Build succeeded!/);
        assert.match(output, /\[mods\/b\] Build succeeded!/);
    });
});
