/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

//@ts-check

const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { StringDecoder } = require("node:string_decoder");

const pairingHowTo = "In Spotfire: Tools > Development > Mods development, paste the URL into Development server URL and click Connect. "
    + "Or connect to the server's address without the key: Spotfire asks for a pairing key, which appears here, "
    + "or you accept the pairing in your coding agent, if it can ask you.";

/** @param {string} root */
function statePath(root) {
    let project = fs.realpathSync(root);
    if (process.platform === "win32") {
        project = project.toLowerCase();
    }
    const directory = path.join(os.homedir(), ".spotfire-mods-relay");
    const relative = path.relative(project, directory);
    if (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
        throw new Error("Relay state must be outside the served project directory.");
    }
    const hash = crypto.createHash("sha256").update(project).digest("hex");
    return path.join(directory, hash);
}

/**
 * The file with the Spotfire clients that this project's development server remembers, next to its state.
 * @param {string} root
 */
function rememberedPath(root) {
    const prefix = statePath(root);
    fs.mkdirSync(path.dirname(prefix), { recursive: true, mode: 0o700 });
    checkDirectory(path.dirname(prefix));
    return `${prefix}-remembered.json`;
}

const controlCommands = ["ping", "status", "stop", "pair"];

/**
 * Reads a relay state file, refusing files that are not private.
 * @param {string} filename
 * @returns {{pid: number, port: number, token: string, httpPort?: number, devPid?: number, root?: string}}
 */
function readState(filename) {
    const stat = fs.lstatSync(filename);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096
        || (process.platform !== "win32" && ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid()))) {
        throw new Error("Relay state file is not private.");
    }
    const state = JSON.parse(fs.readFileSync(filename, "utf8"));
    const expectedPid = Number(/-(\d+)\.json$/.exec(filename)?.[1]);
    if (state.pid !== expectedPid || !Number.isInteger(state.port) || state.port < 1 || state.port > 65535
        || typeof state.token !== "string" || !/^[a-f0-9]{64}$/.test(state.token)) {
        throw new Error("Invalid relay state file.");
    }
    return state;
}

/**
 * Sends one control command to a relay. `reachable` is false only when nothing accepts the
 * connection, which means the relay is gone even if its PID now belongs to another process.
 * @param {{port: number, token: string}} state
 * @param {string} command
 * @param {number} timeout
 * @returns {Promise<{reachable: boolean, reply?: any}>}
 */
function request(state, command, timeout) {
    return new Promise(resolve => {
        const socket = net.createConnection({ host: "127.0.0.1", port: state.port });
        let connected = false;
        let data = "";
        /** @param {{reachable: boolean, reply?: any}} result */
        const finish = result => {
            socket.destroy();
            resolve(result);
        };
        socket.setTimeout(timeout, () => finish({ reachable: connected }));
        socket.on("error", () => finish({ reachable: connected }));
        socket.once("connect", () => {
            connected = true;
            socket.write(`${state.token} ${command}\n`);
        });
        socket.on("data", chunk => {
            data += chunk;
            const end = data.indexOf("\n");
            if (end >= 0) {
                let reply;
                try {
                    reply = JSON.parse(data.slice(0, end));
                } catch {
                    reply = undefined;
                }
                finish({ reachable: true, reply });
            }
        });
        socket.once("close", () => finish({ reachable: connected }));
    });
}

/**
 * Finds the relays recorded for a project that are still running, and removes the state of
 * those that are not.
 * @param {string} prefix
 * @returns {Promise<{filename: string, state?: ReturnType<typeof readState>, status?: any}[]>}
 */
async function liveStates(prefix) {
    let names;
    try {
        names = fs.readdirSync(path.dirname(prefix));
    } catch (error) {
        if (error.code === "ENOENT") {
            return [];
        }
        throw error;
    }
    const pattern = new RegExp(`^${path.basename(prefix)}-(\\d+)\\.json$`);
    const found = await Promise.all(names.map(async name => {
        const match = pattern.exec(name);
        if (!match) {
            return [];
        }
        const filename = path.join(path.dirname(prefix), name);
        const remove = () => {
            try {
                fs.unlinkSync(filename);
            } catch {
                // Another process may have removed it already.
            }
            return [];
        };
        try {
            process.kill(Number(match[1]), 0);
        } catch (error) {
            if (error.code === "ESRCH") {
                return remove();
            }
            if (error.code !== "EPERM") {
                throw error;
            }
        }
        let state;
        try {
            state = readState(filename);
        } catch (error) {
            if (error.code === "ENOENT") {
                return [];
            }
            // A relay may be writing its file right now. Anything older can't be used, and
            // keeping it would block every start with no way to stop it.
            try {
                if (Date.now() - fs.lstatSync(filename).mtimeMs < 5000) {
                    return [{ filename }];
                }
            } catch {
                return [];
            }
            return remove();
        }
        const { reachable, reply } = await request(state, "status", 1000);
        if (!reachable) {
            return remove();
        }
        return [{ filename, state, status: reply?.ok ? reply : undefined }];
    }));
    return found.flat();
}

/** @param {{state?: {pid: number, httpPort?: number, devPid?: number}, status?: any}} relay */
function describeRelay(relay) {
    const pid = relay.status?.devPid ?? relay.state?.devPid ?? relay.state?.pid;
    const url = relay.status?.url ?? (relay.state?.httpPort ? `http://127.0.0.1:${relay.state.httpPort}/` : undefined);
    return [pid && `PID ${pid}`, url].filter(Boolean).join(", ");
}

/** @param {string} directoryPath */
function checkDirectory(directoryPath) {
    const directory = fs.lstatSync(directoryPath);
    if (!directory.isDirectory() || directory.isSymbolicLink()
        || (process.platform !== "win32" && ((directory.mode & 0o077) !== 0 || directory.uid !== process.getuid()))) {
        throw new Error("Relay state directory must be private and not a symbolic link.");
    }
}

/**
 * Throws if this project's development server already runs, saying where.
 * @param {string} root
 */
async function assertNotRunning(root) {
    const prefix = statePath(root);
    const running = await liveStates(prefix);
    if (running.length) {
        const where = describeRelay(running[0]);
        throw new Error(`A development server is already running for this project${where ? ` (${where})` : ""}. `
            + "Use the terminal it runs in, or stop it with `npm run dev:stop` and start again.");
    }
}

/**
 * @param {string} root
 * @param {{
 *   connected: (socket: import("node:net").Socket) => Promise<void>,
 *   control: (command: string) => Promise<Record<string, unknown>>,
 *   details: {httpPort: number, devPid: number}
 * }} handlers
 * @param {Console} logger
 */
async function listen(root, { connected, control, details }, logger) {
    const prefix = statePath(root);
    const filename = `${prefix}-${process.pid}.json`;
    fs.mkdirSync(path.dirname(prefix), { recursive: true, mode: 0o700 });
    checkDirectory(path.dirname(prefix));
    await assertNotRunning(root);

    const token = crypto.randomBytes(32).toString("hex");
    const expected = Buffer.from(token);
    const sockets = new Set();
    const server = net.createServer(socket => {
        sockets.add(socket);
        socket.on("close", () => sockets.delete(socket));
        socket.on("error", error => logger.error("Local MCP connection error:", error.message));
        socket.setTimeout(5000, () => socket.destroy());
        let buffer = Buffer.alloc(0);
        /** @param {Buffer} chunk */
        const authenticate = chunk => {
            buffer = Buffer.concat([buffer, chunk]);
            const end = buffer.indexOf(10);
            if (end < 0 && buffer.length <= 128) {
                return;
            }
            socket.pause();
            socket.removeListener("data", authenticate);
            const line = end < 0 ? Buffer.alloc(0) : buffer.subarray(0, end);
            const separator = line.indexOf(32);
            const supplied = separator < 0 ? line : line.subarray(0, separator);
            const command = separator < 0 ? undefined : line.subarray(separator + 1).toString();
            if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)
                || (command !== undefined && !controlCommands.includes(command))) {
                socket.destroy();
                return;
            }
            if (command !== undefined) {
                control(command).then(
                    reply => socket.end(`${JSON.stringify(reply)}\n`),
                    error => socket.end(`${JSON.stringify({ ok: false, error: error.message })}\n`));
                return;
            }
            socket.setTimeout(0);
            const remaining = buffer.subarray(end + 1);
            if (remaining.length) {
                socket.unshift(remaining);
            }
            socket.write("ok\n");
            connected(socket).then(() => socket.resume(), error => {
                logger.error("Could not attach MCP client:", error.message);
                socket.destroy();
            });
        };
        socket.on("data", authenticate);
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            server.removeListener("error", reject);
            resolve(undefined);
        });
    });
    server.on("error", error => logger.error("Local MCP server error:", error.message));
    const address = server.address();
    if (!address || typeof address === "string") {
        server.close();
        throw new Error("Local MCP endpoint has no TCP address.");
    }
    let written = false;
    try {
        fs.writeFileSync(filename, JSON.stringify({
            pid: process.pid, port: address.port, token,
            httpPort: details.httpPort, devPid: details.devPid, root: fs.realpathSync(root)
        }), { flag: "wx", mode: 0o600 });
        written = true;
        if ((await liveStates(prefix)).length !== 1) {
            throw new Error("Another development server started for this project at the same time.");
        }
    } catch (error) {
        if (written) {
            fs.unlinkSync(filename);
        }
        server.close();
        throw error;
    }
    return () => {
        for (const socket of sockets) {
            socket.destroy();
        }
        server.close();
        try {
            fs.unlinkSync(filename);
        } catch (error) {
            logger.error("Could not remove relay state:", error.message);
        }
    };
}

/**
 * Finds this project's running relay, if any.
 * @param {string} root
 */
async function findRelay(root) {
    const prefix = statePath(root);
    try {
        checkDirectory(path.dirname(prefix));
    } catch (error) {
        if (error.code === "ENOENT") {
            return undefined;
        }
        throw error;
    }
    const relays = (await liveStates(prefix)).filter(relay => relay.state);
    if (relays.length > 1) {
        throw new Error("More than one development server is running for this project. Stop them with `npm run dev:stop`.");
    }
    return relays[0];
}

/**
 * Opens an authenticated MCP connection to a relay.
 * @param {{port: number, token: string}} state
 * @returns {Promise<import("node:net").Socket>}
 */
function connectRelay(state) {
    return new Promise((resolve, reject) => {
        const socket = net.createConnection({ host: "127.0.0.1", port: state.port });
        socket.setTimeout(5000, () => socket.destroy(new Error("Local MCP connection timed out.")));
        socket.once("error", reject);
        socket.once("close", () => reject(new Error("Connection closed.")));
        socket.once("connect", () => socket.write(`${state.token}\n`));
        let response = Buffer.alloc(0);
        /** @param {Buffer} chunk */
        const authenticate = chunk => {
            response = Buffer.concat([response, chunk]);
            const end = response.indexOf(10);
            if (end < 0 && response.length <= 128) {
                return;
            }
            socket.removeListener("data", authenticate);
            if (end < 0 || response.subarray(0, end).toString() !== "ok") {
                socket.destroy(new Error("Local MCP authentication failed."));
                return;
            }
            socket.pause();
            socket.setTimeout(0);
            socket.removeAllListeners("error");
            socket.removeAllListeners("close");
            const remaining = response.subarray(end + 1);
            if (remaining.length) {
                socket.unshift(remaining);
            }
            resolve(socket);
        };
        socket.on("data", authenticate);
    });
}

/**
 * Calls `onMessage` with each newline-delimited JSON-RPC message read from a stream.
 * @param {NodeJS.ReadableStream} stream
 * @param {(message: any) => void} onMessage
 */
function readMessages(stream, onMessage) {
    const decoder = new StringDecoder("utf8");
    let buffer = "";
    stream.on("data", chunk => {
        buffer += typeof chunk === "string" ? chunk : decoder.write(chunk);
        let end;
        while ((end = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, end).replace(/\r$/, "");
            buffer = buffer.slice(end + 1);
            if (!line.trim()) {
                continue;
            }
            let message;
            try {
                message = JSON.parse(line);
            } catch {
                console.error("Ignoring a message that is not JSON.");
                continue;
            }
            onMessage(message);
        }
    });
}

const offline = "No development server is running for this project. Run `npm run dev` in the project; "
    + "the Spotfire tools appear when it starts.";

/**
 * Serves MCP over stdio for the coding client and forwards it to this project's development
 * server. The client stays connected while the development server is stopped or restarted:
 * the adapter answers `initialize` itself, waits for the server, and replays `initialize` to
 * each server it attaches to.
 * @param {string} root
 */
function attach(root) {
    const { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } = require("@modelcontextprotocol/sdk/types.js");
    /** @param {unknown} message */
    const send = message => process.stdout.write(`${JSON.stringify(message)}\n`);
    /** @type {any} */
    let initialize;
    /** @type {import("node:net").Socket | undefined} */
    let socket;
    let ready = false;
    let ended = false;
    let attachments = 0;
    /** @type {string | undefined} */
    let replay;
    /** @type {NodeJS.Timeout | undefined} */
    let retry;
    /** @type {string | undefined} */
    let lastNotice;
    /** @type {any[]} */
    let queue = [];
    /** Requests from the coding client that the server has not answered yet. */
    const pending = new Set();

    /** @param {string} notice */
    const notify = notice => {
        if (notice !== lastNotice) {
            lastNotice = notice;
            console.error(notice);
        }
    };

    /** @param {any} message */
    function answerOffline(message) {
        const empty = {
            "tools/list": { tools: [] },
            "ping": {}
        };
        if (Object.hasOwn(empty, message.method)) {
            send({ jsonrpc: "2.0", id: message.id, result: empty[message.method] });
        } else {
            send({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: offline } });
        }
    }

    /** @param {any} message */
    function forward(message) {
        if ("id" in message && message.method) {
            pending.add(message.id);
        }
        socket?.write(`${JSON.stringify(message)}\n`);
    }

    readMessages(process.stdin, message => {
        if (message.method === "initialize" && "id" in message) {
            initialize = message;
            const requested = message.params?.protocolVersion;
            send({
                jsonrpc: "2.0", id: message.id, result: {
                    protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : LATEST_PROTOCOL_VERSION,
                    capabilities: { tools: { listChanged: true } },
                    serverInfo: { name: "spotfire-mods-dev-server", version: require("./package.json").version }
                }
            });
            void connect();
        } else if (message.method === "notifications/initialized") {
            // Each server gets its own after the replayed initialize.
        } else if (ready) {
            forward(message);
        } else if (socket) {
            queue.push(message);
        } else if ("id" in message && message.method) {
            answerOffline(message);
        }
    });
    process.stdin.once("end", () => {
        ended = true;
        clearTimeout(retry);
        socket?.end();
    });

    function scheduleConnect() {
        clearTimeout(retry);
        if (!ended) {
            retry = setTimeout(() => void connect(), 1000);
        }
    }

    async function connect() {
        if (ended || socket || !initialize) {
            return;
        }
        let relay;
        try {
            relay = await findRelay(root);
        } catch (error) {
            notify(error.message);
            scheduleConnect();
            return;
        }
        if (!relay?.state) {
            notify(offline);
            scheduleConnect();
            return;
        }
        let connection;
        try {
            connection = await connectRelay(relay.state);
        } catch (error) {
            notify(`Could not connect to the development server: ${error.message}`);
            scheduleConnect();
            return;
        }
        if (ended || socket) {
            connection.destroy();
            return;
        }
        socket = connection;
        socket.on("error", error => console.error("Development server connection error:", error.message));
        socket.once("close", disconnected);
        replay = `spotfire-relay-attach-${++attachments}`;
        readMessages(socket, received);
        socket.resume();
        socket.write(`${JSON.stringify({ ...initialize, id: replay })}\n`);
    }

    /** @param {any} message */
    function received(message) {
        if (replay !== undefined && message.id === replay && !message.method) {
            replay = undefined;
            if (message.error) {
                console.error("The development server refused the MCP connection:", message.error.message);
                socket?.destroy();
                return;
            }
            socket?.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
            ready = true;
            notify("Attached to the development server.");
            const queued = queue;
            queue = [];
            queued.forEach(forward);
            send({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
            return;
        }
        if ("id" in message && !message.method) {
            pending.delete(message.id);
        }
        send(message);
    }

    function disconnected() {
        const wasReady = ready;
        socket = undefined;
        ready = false;
        replay = undefined;
        for (const id of pending) {
            send({
                jsonrpc: "2.0", id, error: {
                    code: -32603,
                    message: "The development server stopped; the request's outcome is unknown. Check the analysis before retrying a change."
                }
            });
        }
        pending.clear();
        const queued = queue;
        queue = [];
        queued.filter(message => "id" in message && message.method).forEach(answerOffline);
        if (ended) {
            return;
        }
        if (wasReady) {
            send({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
            notify("The development server stopped. Waiting for it to start again.");
        }
        scheduleConnect();
    }
}

/**
 * Runs `--status`, `--stop` or `--pair` against this project's development server.
 * @param {string} root
 * @param {"status" | "stop" | "pair"} name
 * @returns {Promise<number>} The exit code.
 */
async function command(root, name) {
    const relay = await findRelay(root);
    if (!relay?.state) {
        console.log("No development server is running for this project. Start one with `npm run dev`.");
        return name === "stop" ? 0 : 1;
    }
    const { reachable, reply } = await request(relay.state, name, 5000);
    if (!reachable || !reply) {
        console.error("The development server did not answer. It may be from an older version: stop it in its terminal.");
        return 1;
    }
    if (!reply.ok) {
        console.error(reply.error);
        return 1;
    }
    if (name === "status") {
        console.log(`Development server running for ${reply.root}`);
        console.log(`  Process:  ${reply.devPid}`);
        console.log(`  Server:   ${reply.url}`);
        if (Array.isArray(reply.mods)) {
            console.log(`  Mods:     ${reply.mods.length === 0 ? "none found" : reply.mods.join(", ")}`);
        }
        console.log(`  Spotfire: ${reply.spotfire}`);
        if (Array.isArray(reply.agents)) {
            console.log(`  Coding agents: ${reply.agents.length === 0 ? "none attached"
                : reply.agents.map(agent => `${agent.name} (${agent.confirmsPairing
                    ? "declares MCP elicitation, so it is asked to confirm a pairing; not every client shows the prompt"
                    : "no MCP elicitation: type the key from this terminal"})`).join("; ")}`);
        }
    } else if (name === "pair") {
        console.log(`Connect Spotfire to ${reply.pairingUrl}`);
        console.log(pairingHowTo);
        console.log("The URL is valid for one connection and expires after five minutes.");
    } else {
        const filename = relay.filename;
        for (let i = 0; i < 100 && fs.existsSync(filename); i++) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        console.log(fs.existsSync(filename)
            ? `Asked the development server (PID ${reply.devPid}) to stop, but it is still running.`
            : `Stopped the development server (PID ${reply.devPid}).`);
        return fs.existsSync(filename) ? 1 : 0;
    }
    return 0;
}

module.exports = { listen, attach, command, assertNotRunning, pairingHowTo, rememberedPath };
