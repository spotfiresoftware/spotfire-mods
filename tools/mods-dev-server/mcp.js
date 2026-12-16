#!/usr/bin/env node

/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

//@ts-check

const { Console } = require("node:console");
const { randomBytes, randomInt, randomUUID, timingSafeEqual } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { ListToolsRequestSchema, ListToolsResultSchema, CallToolRequestSchema, CallToolResultSchema, ElicitResultSchema, McpError, ErrorCode } = require("@modelcontextprotocol/sdk/types.js");
const { WebSocketServer, WebSocket } = require("ws");
const devServer = require("./server");
const localMcp = require("./local-mcp");
const { openRemembered, resumeText } = require("./remembered");
const { pairingHowTo } = localMcp;
const { spawn } = require("node:child_process");

const { version } = require("./package.json");
const logger = new Console({ stdout: process.stderr, stderr: process.stderr });
const pairingLifetime = 5 * 60 * 1000;
/** Wrong keys a socket may try after asking for its own key, before it is closed. */
const maxKeyTries = 3;
/** Keys that sockets may ask for each minute, so that a web page cannot flood the terminal and the clipboard. */
const maxKeyRequestsPerMinute = 5;
/** Pairing requests that may wait for the user at a time; a new one closes the oldest. */
const maxPendingRequests = 3;
/**
 * How long a prompt in an agent host waits for the user. A request waits as long as Spotfire keeps it open, but the
 * MCP SDK needs a timeout: this is the longest a timer allows, about 24 days.
 */
const promptTimeout = 2 ** 31 - 1;

/**
 * A signal aborted when any of `signals` is. Unlike AbortSignal.any, the sources hold it strongly, so it still fires
 * when nothing else keeps it.
 * @param {...AbortSignal} signals
 */
function linkedSignal(...signals) {
    const linked = new AbortController();
    for (const signal of signals) {
        if (signal.aborted) {
            linked.abort();
        } else {
            signal.addEventListener("abort", () => linked.abort(), { once: true });
        }
    }
    return linked.signal;
}

/** A pairing key that is short enough to read out or type: 32 bits, and a few wrong tries end it. */function newPairingKey() {
    const random = randomBytes(4).toString("hex");
    return `${random.slice(0, 4)}-${random.slice(4)}`;
}

/**
 * Whether a supplied pairing key is the expected one.
 * @param {unknown} supplied
 * @param {string | undefined} expected
 */
function isKey(supplied, expected) {
    if (typeof supplied !== "string" || !expected) {
        return false;
    }
    const a = Buffer.from(supplied);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}

/** Spotfire's tools for an end-to-end test: the assistant's turn, and undoing what came through this connection. */
const undoTools = { ask: "ask_spotfire", get: "get_undo_state", undo: "undo_to_state" };

/** The relay's own tool that ends the test ask_spotfire opened. */
const endTestTool = {
    name: "end_test",
    description: "Ends the test that ask_spotfire opened: undoes the changes made through this development server since, "
        + "so the user's analysis is back as it was. Call it when you have inspected the result. Lists the steps undo "
        + "could not take back (such as saving a skill or reloading data): tell the user about them. If the user "
        + "changed the analysis meanwhile, nothing is undone: ask the user what to do.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false }
};

/** How long wait_for_spotfire waits by default, and at most, in seconds. */
const waitSeconds = { default: 300, max: 600 };

/** The relay's own tool that waits, before Spotfire is paired, until it pairs. */
const waitTool = {
    name: "wait_for_spotfire",
    description: "Waits until Spotfire pairs with this development server: call it instead of ending your turn. If your "
        + "coding client can show prompts, it shows the user the pairing steps, and then asks them to accept the pairing "
        + "with a code that Spotfire shows too. Otherwise the first call may return at once with the pairing steps: "
        + "write them to the user in your message text (the user doesn't see tool results or your reasoning) and call it "
        + "again in that message to wait. "
        + "Returns when Spotfire is connected (its tools are then listed), when the user declines or stops waiting in a "
        + "prompt, or when the time is up: then end your turn and wait for the user.",
    inputSchema: {
        type: "object",
        properties: {
            seconds: {
                type: "integer", minimum: 1, maximum: waitSeconds.max,
                description: `How long to wait for Spotfire to ask to pair, in seconds (default ${waitSeconds.default}). `
                    + "The time doesn't run while the user is asked to accept the pairing."
            }
        },
        additionalProperties: false
    },
    annotations: { readOnlyHint: true }
};

/**
 * Copies text to the clipboard with the platform's clipboard command, unless SPOTFIRE_MODS_NO_CLIPBOARD is set.
 * Resolves false when there is no clipboard (e.g. over SSH or in a container); never rejects.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
function copyToClipboard(text) {
    if (process.env.SPOTFIRE_MODS_NO_CLIPBOARD) {
        return Promise.resolve(false);
    }
    /** @type {[string, string[]] | null} */
    const command = process.platform === "win32" ? ["clip", []]
        : process.platform === "darwin" ? ["pbcopy", []]
            : process.env.WAYLAND_DISPLAY ? ["wl-copy", []]
                : process.env.DISPLAY ? ["xclip", ["-selection", "clipboard"]] : null;
    if (!command) {
        return Promise.resolve(false);
    }
    return new Promise(resolve => {
        const child = spawn(command[0], command[1], { stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
        child.on("error", () => resolve(false));
        child.on("close", code => resolve(code === 0));
        child.stdin.on("error", () => resolve(false));
        child.stdin.end(text);
    });
}

async function main() {
    const { values } = parseArgs({
        options: {
            root: { type: "string", default: "." },
            port: { type: "string" },
            origin: { type: "string", multiple: true },
            timeout: { type: "string", default: "120000" },
            dev: { type: "boolean", default: false },
            attach: { type: "boolean", default: false },
            status: { type: "boolean", default: false },
            stop: { type: "boolean", default: false },
            pair: { type: "boolean", default: false },
            "allow-changes": { type: "boolean", default: false },
            "test-minutes": { type: "string", default: "10" }
        }
    });
    const commands = /** @type {const} */ (["status", "stop", "pair"]).filter(name => values[name]);
    if (commands.length) {
        if (commands.length > 1 || values.dev || values.attach) {
            throw new Error("Use one of --status, --stop and --pair on its own.");
        }
        process.exitCode = await localMcp.command(values.root, commands[0]);
        return;
    }
    if (values.attach) {
        if (values.dev) {
            throw new Error("--attach and --dev cannot be combined.");
        }
        localMcp.attach(values.root);
        return;
    }
    // npm run dev prefers 8090, the address Spotfire's connect page offers, and takes a free port when another
    // project's server has it. An explicit --port fails if busy. SPOTFIRE_MODS_DEV_PORT changes the preferred port.
    const port = Number(values.port ?? (values.dev ? process.env.SPOTFIRE_MODS_DEV_PORT || "8090" : "8090"));
    const retryPort = values.dev === true && values.port === undefined;
    const timeout = Number(values.timeout);
    if (!Number.isInteger(port) || port < 0 || port > 65535
        || !Number.isInteger(timeout) || timeout < 1 || timeout > 600000) {
        throw new Error("Specify --port 0..65535 and --timeout 1..600000 ms.");
    }
    const testMinutes = Number(values["test-minutes"]);
    if (!(testMinutes > 0 && testMinutes <= 120)) {
        throw new Error("Specify --test-minutes above 0 and at most 120.");
    }
    const origins = values.origin || [];
    if (values.dev) {
        // Before serving, so a duplicate does not print a URL of its own.
        await localMcp.assertNotRunning(values.root);
    }
    const http = devServer.start({
        root: values.root, port, host: "127.0.0.1", open: false,
        retryPort, logger, mcpRelay: true, ignoreNodeModules: values.dev
    });
    const sockets = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
    /** @type {import("ws").WebSocket | undefined} */
    let target;
    /** @type {string | undefined} */
    let generation;
    /** @type {Map<string, {socket: import("ws").WebSocket, generation?: string, method: string, resolve: (value: unknown) => void, reject: (error: Error) => void, timer: NodeJS.Timeout}>} */
    const pending = new Map();
    /** @type {Set<Server>} */
    const clients = new Set();
    /** @type {(() => void) | undefined} */
    let closeLocal;
    let stopping = false;
    /**
     * Without --allow-changes the relay offers Spotfire's read-only tools and the mod development tools, whose changes
     * run_verification undoes; the others change the open analysis for good. Any program of this user can attach to
     * the relay, e.g. an agent's shell around its coding client's tool approvals, so those are opt-in.
     */
    const allowChanges = values["allow-changes"];
    const modTools = new Set(["connect_mod", "run_verification", "get_mod_status", "get_mod_log"]);
    /** @type {Map<string, boolean> | undefined} Spotfire's tools by name: whether each changes the analysis. */
    let changingTools;
    /**
     * Whether ask_spotfire runs as a test: without --allow-changes, when Spotfire can undo what came through this
     * connection (get_undo_state, undo_to_state). The server notes the undo state before the assistant's turn, leaves
     * its changes for the agent to inspect, and undoes them when the test ends.
     */
    let testsAvailable = false;
    /** @type {{ state: string, client: Server, timer: NodeJS.Timeout, reminder: NodeJS.Timeout } | undefined} */
    let test;
    let attachedClients = 0;
    /** @type {string | undefined} */
    let key;
    let keyExpiresAt = 0;
    /** Pairings refused while the current key was valid: after maxRefusedPairings, the key stops working. */
    let refusedPairings = 0;
    const maxRefusedPairings = 5;
    /** @type {NodeJS.Timeout | undefined} */
    let keyTimer;

    function issuePairingKey() {
        if (stopping || target) {
            return undefined;
        }
        const address = http.address();
        if (!address || typeof address === "string") {
            throw new Error("No TCP address for relay.");
        }
        clearTimeout(keyTimer);
        key = newPairingKey();
        refusedPairings = 0;
        keyExpiresAt = Date.now() + pairingLifetime;
        keyTimer = setTimeout(() => {
            key = undefined;
            logger.log(values.dev && process.connected
                ? "Pairing URL expired. Press R here, or run `npm run dev:pair`, for a new URL."
                : values.dev
                    ? "Pairing URL expired. Run `npm run dev:pair` for a new URL."
                    : "Pairing URL expired. Restart the relay to generate a new URL.");
        }, pairingLifetime);
        keyTimer.unref();
        const url = `http://127.0.0.1:${address.port}/#${key}`;
        logger.log("Connect Spotfire to %s", url);
        logger.log(pairingHowTo);
        void copyToClipboard(url).then(copied => copied && logger.log("The pairing URL is on the clipboard."));
        return url;
    }

    function toolsChanged() {
        for (const client of clients) {
            void client.notification({ method: "notifications/tools/list_changed" })
                .catch(error => logger.error("Could not notify tool discovery:", error.message));
        }
    }

    /** @param {string} message */
    function failPending(message) {
        for (const call of pending.values()) {
            clearTimeout(call.timer);
            call.reject(new Error(message));
        }
        pending.clear();
    }

    async function stop() {
        if (stopping) {
            return;
        }
        stopping = true;
        clearTimeout(keyTimer);
        key = undefined;
        if (test) {
            // Before the connection to Spotfire goes: undo works only through it.
            await Promise.race([endTest("the development server is stopping"), new Promise(resolve => setTimeout(resolve, 5000).unref())]);
        }
        closeLocal?.();
        failPending("Relay stopped.");
        for (const socket of sockets.clients) {
            socket.terminate();
        }
        sockets.close();
        http.close();
        // close() waits for every open connection, e.g. a mod view's live reload or a request a browser left open; the
        // file watcher and live reload end only when it has closed.
        http.closeAllConnections?.();
        await Promise.all([...clients].map(client => client.close()));
    }

    // dev.js sets this, so a stop requested from another terminal stops the watchers too.
    const devPid = Number(process.env.SPOTFIRE_MODS_DEV_PID) || process.pid;
    const supervised = values.dev && Boolean(process.env.SPOTFIRE_MODS_DEV_PID);

    function stopAndDisconnect() {
        void stop().then(() => {
            if (process.connected) {
                process.disconnect();
            }
            // Whatever still holds the process open, a stop that was asked for ends it.
            setTimeout(() => process.exit(), 3000).unref();
        });
    }

    function requestStop() {
        if (supervised && process.connected) {
            process.send("stop-request");
            setTimeout(stopAndDisconnect, 3000).unref();
        } else {
            stopAndDisconnect();
        }
    }

    /** @param {string} command */
    async function control(command) {
        const address = http.address();
        const base = {
            ok: true, pid: process.pid, devPid, root: fs.realpathSync(values.root),
            url: address && typeof address !== "string" ? `http://127.0.0.1:${address.port}/` : undefined
        };
        if (command === "ping") {
            return { ok: true };
        }
        if (command === "status") {
            const minutes = Math.ceil((keyExpiresAt - Date.now()) / 60000);
            return {
                ...base, spotfire: target ? "connected"
                    : key && Date.now() < keyExpiresAt
                        ? `not connected; pairing URL valid for ${minutes} more minute${minutes === 1 ? "" : "s"}`
                        : "not connected; pairing URL expired (run `npm run dev:pair` for a new one)",
                agents: [...clients].map(client => {
                    const info = client.getClientVersion();
                    return {
                        name: info ? `${info.name} ${info.version}` : "(not initialized)",
                        confirmsPairing: Boolean(client.getClientCapabilities()?.elicitation)
                    };
                }),
                // A workspace's mods, each at the URL of its folder.
                mods: base.url && !fs.existsSync(path.join(values.root, "mod-manifest.json"))
                    ? devServer.findModFolders(values.root, 3).map(folder => base.url + folder.slice(1))
                    : undefined
            };
        }
        if (command === "pair") {
            if (target) {
                return { ok: false, error: "Spotfire is connected. Disconnect it in Spotfire before pairing again." };
            }
            return { ...base, pairingUrl: issuePairingKey() };
        }
        if (command === "stop") {
            logger.log("Stopping: requested from another terminal.");
            setImmediate(requestStop);
            return base;
        }
        throw new Error("Unknown command.");
    }

    if (!values.dev) {
        process.stdin.once("end", () => { void stop(); });
    } else {
        process.on("message", message => {
            if (message === "stop") {
                stopAndDisconnect();
            } else if (message === "renew-pairing") {
                if (target) {
                    logger.log("Disconnect Spotfire before generating another pairing URL.");
                } else {
                    issuePairingKey();
                }
            } else if (message === "keep-test") {
                keepTest();
            }
        });
        process.once("disconnect", () => { void stop(); });
    }
    process.once("SIGINT", () => { void stop(); });
    process.once("SIGTERM", () => { void stop(); });
    // Closing the terminal window; Windows ends the process shortly after.
    process.once("SIGHUP", () => { void stop().finally(() => process.exit(0)); });

    http.on("upgrade", (request, socket, head) => {
        if (request.url !== "/mcp-relay") {
            return;
        }
        if (origins.length && !origins.includes(request.headers.origin || "")) {
            socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
            return;
        }
        sockets.handleUpgrade(request, socket, head, client => sockets.emit("connection", client));
    });
    /** When sockets asked for their own pairing keys in the last minute. */
    let keyRequests = [];
    const remembered = openRemembered(localMcp.rememberedPath(values.root));

    /**
     * Whether a client that resumes a remembered pairing connected to this server's own address.
     * @param {unknown} origin
     */
    function isOwnOrigin(origin) {
        const address = http.address();
        if (typeof origin !== "string" || !address || typeof address === "string") {
            return false;
        }
        try {
            const url = new URL(origin);
            return url.protocol === "http:" && url.origin === origin
                && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) && url.port === String(address.port);
        } catch {
            return false;
        }
    }
    /**
     * The pairing requests that wait for the user, oldest first, and how to ask for the user's confirmation of each:
     * unprompted in an agent host, or inside an agent's wait_for_spotfire call.
     * @type {Map<import("ws").WebSocket, { askHost: (host: Server) => void, askInCall: (waiter: Waiter) => void }>}
     */
    const pairingRequests = new Map();
    /**
     * @typedef {object} Waiter An agent in a wait_for_spotfire call.
     * @property {((params: object, options: object) => Promise<{ action: string }>) | undefined} ask Asks the user
     *     inside the call; undefined when the agent's client has no MCP elicitation.
     * @property {AbortSignal} signal Aborted when the call ends.
     * @property {(text: string) => void} done Ends the call with this answer.
     * @property {() => () => void} hold Stops the time limit while the user is asked; the returned function lets it
     *     run on with the time that was left, once no prompt is open.
     * @property {() => void} [withdrawSteps] Withdraws the prompt that shows the user how to pair.
     */
    /** @type {Set<Waiter>} The agents waiting for Spotfire to pair. */
    const waiters = new Set();
    /** @type {WeakMap<Server, number>} When wait_for_spotfire last gave an agent without prompts the pairing steps. */
    let stepsGiven = new WeakMap();
    /** After this long, an agent that waits for Spotfire is given the steps again. */
    const stepsLifetime = waitSeconds.max * 1000;

    /** @param {string} text */
    function settleWaiters(text) {
        for (const waiter of [...waiters]) {
            waiter.done(text);
        }
    }

    /**
     * Waits until Spotfire pairs, and meanwhile asks the user to confirm pairing requests inside this call: hosts
     * such as VS Code's agent sessions show an elicitation only while one of the server's tool calls runs.
     * @param {Record<string, unknown> | undefined} args
     * @param {Server} mcp
     * @param {{ signal: AbortSignal, sendRequest: Function }} extra
     */
    async function waitForSpotfire(args, mcp, extra) {
        /** @param {string} text */
        const answer = text => ({ content: [{ type: "text", text }] });
        if (target) {
            return answer("Spotfire is connected: its tools are listed now.");
        }
        // A client that can ask the user is shown the steps in a prompt while the call waits (see showSteps): agents
        // tend to put steps that they show right before the next call in their hidden reasoning.
        const confirms = Boolean(mcp.getClientCapabilities()?.elicitation);
        if (!confirms && pairingRequests.size === 0 && Date.now() - (stepsGiven.get(mcp) ?? -Infinity) > stepsLifetime) {
            stepsGiven.set(mcp, Date.now());
            return answer(pairingSteps());
        }
        const requested = Number(args?.seconds ?? waitSeconds.default);
        const seconds = Number.isFinite(requested) ? Math.min(Math.max(Math.round(requested), 1), waitSeconds.max)
            : waitSeconds.default;
        return await new Promise(resolve => {
            const ended = new AbortController();
            let remaining = seconds * 1000;
            let deadline = 0;
            let holds = 0;
            /** @type {NodeJS.Timeout | undefined} */
            let timer;
            const runTimer = () => {
                deadline = Date.now() + remaining;
                timer = setTimeout(() => waiter.done(`Spotfire has not paired in ${seconds} second${seconds === 1 ? "" : "s"}.`
                    + (pairingRequests.size ? " A pairing request from Spotfire is still waiting." : "")
                    + " Call wait_for_spotfire again to keep waiting, or end your turn and wait for the user."), remaining);
            };
            /** @type {Waiter} */
            const waiter = {
                ask: confirms
                    ? (params, options) => extra.sendRequest({ method: "elicitation/create", params }, ElicitResultSchema, options)
                    : undefined,
                signal: ended.signal,
                done(text) {
                    if (ended.signal.aborted) {
                        return;
                    }
                    clearTimeout(timer);
                    waiters.delete(waiter);
                    extra.signal.removeEventListener("abort", cancelled);
                    ended.abort();
                    resolve(answer(text));
                },
                hold() {
                    if (holds++ === 0) {
                        clearTimeout(timer);
                        remaining = Math.max(deadline - Date.now(), 0);
                    }
                    let released = false;
                    return () => {
                        if (released) {
                            return;
                        }
                        released = true;
                        if (--holds === 0 && !ended.signal.aborted) {
                            runTimer();
                        }
                    };
                }
            };
            runTimer();
            const cancelled = () => waiter.done("Stopped waiting.");
            extra.signal.addEventListener("abort", cancelled);
            waiters.add(waiter);
            for (const request of pairingRequests.values()) {
                request.askInCall(waiter);
            }
            if (waiter.ask && pairingRequests.size === 0) {
                showSteps(waiter);
            }
        });
    }

    /** The server's plain address, and a URL with a pairing key, which pairs any Spotfire without a prompt. */
    function pairingUrls() {
        const address = http.address();
        const plain = address && typeof address !== "string" ? `http://127.0.0.1:${address.port}/` : undefined;
        return { plain, withKey: key && Date.now() < keyExpiresAt && plain ? `${plain}#${key}` : issuePairingKey() ?? plain };
    }

    /** What wait_for_spotfire tells an agent whose client can't ask the user to show them before it waits. */
    function pairingSteps() {
        return "Spotfire is not paired yet. Write these steps to the user as they are, in the text of your next message, "
            + "since the user doesn't see tool results or your reasoning. In that same message, call wait_for_spotfire "
            + "again to wait while they follow them:\n\n"
            + "In Spotfire, open the analysis to use, then **Tools > Development > Mods development**, put "
            + `\`${pairingUrls().withKey}\` into **Development server URL** and click **Connect**.`;
    }

    /**
     * Shows the user how to pair, in a prompt inside the agent's wait_for_spotfire call, so the steps don't depend on
     * the agent's message. The host frames it as a confirmation, so it says what its buttons do. A pairing request
     * from Spotfire withdraws it and asks for the code instead.
     * @param {Waiter} waiter
     */
    function showSteps(waiter) {
        const { plain, withKey } = pairingUrls();
        const steps = new AbortController();
        waiter.withdrawSteps = () => steps.abort();
        waiter.ask({
            message: "To let your coding agent use an analysis: in Spotfire, open the analysis, then Tools > Development > "
                + `Mods development, put ${plain ?? withKey} into Development server URL and click Connect. Spotfire then `
                + "shows a code, and you are asked here to accept it."
                + (plain && withKey !== plain ? ` If Spotfire shows no code, connect to ${withKey} instead.` : "")
                + " Accept keeps waiting for Spotfire; Decline stops waiting.",
            requestedSchema: { type: "object", properties: {} }
        }, { signal: linkedSignal(waiter.signal, steps.signal), timeout: promptTimeout }).then(result => {
            if (!steps.signal.aborted && !waiter.signal.aborted && result.action !== "accept") {
                waiter.done("The user stopped waiting in the pairing steps: end your turn and wait for the user.");
            }
        }, () => {});
    }

    sockets.on("connection", socket => {
        let authenticated = false;
        let authenticationTimer = setTimeout(() => socket.close(1008, "Pairing timed out."), 5000);
        // The key this socket asked for: it pairs only this socket, and is shown only in the terminal.
        /** @type {string | undefined} */
        let socketKey;
        let socketKeyTries = 0;
        /** The challenge this socket got to resume a remembered pairing; each socket gets one. */
        /** @type {string | undefined} */
        let challenge;
        let resumeAsked = false;
        /** Ends the prompts in the agents' hosts that ask the user to confirm this socket's pairing. */
        const confirmation = new AbortController();
        /** Ends the prompts sent unprompted, when an agent waiting in wait_for_spotfire asks instead. */
        let unprompted = new AbortController();
        /** @type {Waiter | undefined} The agent that asks the user inside its wait_for_spotfire call. */
        let askingWaiter;
        /** @type {string | undefined} The code the user compares, once an agent host has been asked to confirm. */
        let code;

        /** @param {number} version */
        function pair(version) {
            if (target) {
                socket.close(1013, "Another analysis is connected.");
                return;
            }
            key = undefined;
            socketKey = undefined;
            clearTimeout(keyTimer);
            authenticated = true;
            clearTimeout(authenticationTimer);
            confirmation.abort();
            pairingRequests.delete(socket);
            for (const other of pairingRequests.keys()) {
                other.close(1013, "Another analysis is connected.");
            }
            pairingRequests.clear();
            target = socket;
            generation = version === 2 ? randomUUID() : undefined;
            changingTools = undefined;
            socket.send(JSON.stringify({ type: "attached", version, generation }));
            toolsChanged();
            logger.log("Spotfire relay connected.");
            stepsGiven = new WeakMap();
            settleWaiters("Spotfire is connected: its tools are listed now.");
        }

        /**
         * Asks the user to accept this socket's pairing. The first time, sends Spotfire the code that the prompt shows,
         * for the user to compare. The code only identifies the request: it is never accepted as a key, and only the
         * user's answer in the agent host pairs.
         * @param {(params: object, options: object) => Promise<{ action: string }>} send
         * @param {AbortSignal} signal
         * @param {(answer: string) => void} [settled] Told "decline" or "cancel" when the user doesn't accept.
         */
        function confirm(send, signal, settled) {
            if (!code) {
                code = String(randomInt(10000)).padStart(4, "0");
                logger.log("Or accept the pairing in your coding agent: it shows the code %s, as Spotfire does.", code);
                socket.send(JSON.stringify({ type: "pairingCode", code }));
            }
            const address = http.address();
            const server = address && typeof address !== "string" ? ` at http://127.0.0.1:${address.port}/` : "";
            send({
                message: `Spotfire asks to connect to this coding agent through the mods development server${server}. `
                    + `The agent can then use the analysis that is open in Spotfire. Accept only if Spotfire shows the code ${code}.`,
                requestedSchema: { type: "object", properties: {} }
            }, { signal, timeout: promptTimeout }).then(result => {
                if (authenticated || socket.readyState !== WebSocket.OPEN) {
                    return;
                }
                if (result.action === "accept") {
                    logger.log("Pairing accepted in the coding agent.");
                    pair(2);
                } else {
                    // Some hosts decline without asking anyone, so the request keeps waiting for the key.
                    if (result.action === "decline") {
                        logger.log("Pairing declined in the coding agent. The pairing key still works.");
                    }
                    settled?.(result.action);
                }
            }, error => {
                if (!signal.aborted) {
                    logger.error("Could not ask the coding agent to confirm the pairing:", error.message);
                    settled?.("error");
                }
            });
        }

        /**
         * Asks an agent host, unprompted. Hosts that show a prompt only during a tool call decline it at once; an agent
         * waiting in wait_for_spotfire is asked inside its call instead.
         * @param {Server} host
         */
        function askHost(host) {
            if (!askingWaiter) {
                confirm((params, options) => host.elicitInput(params, options),
                    linkedSignal(confirmation.signal, unprompted.signal));
            }
        }

        /**
         * Asks inside an agent's wait_for_spotfire call, once per request at a time, also after a prompt sent unprompted
         * was declined, and withdraws the unprompted prompts so the user isn't asked twice.
         * @param {Waiter} waiter
         */
        function askInCall(waiter) {
            if (askingWaiter || !waiter.ask || waiter.signal.aborted) {
                return;
            }
            askingWaiter = waiter;
            waiter.withdrawSteps?.();
            unprompted.abort();
            unprompted = new AbortController();
            // The user may take a while to compare the codes: the time limit is only for Spotfire to ask.
            const release = waiter.hold();
            confirmation.signal.addEventListener("abort", release, { once: true });
            waiter.signal.addEventListener("abort", () => {
                if (askingWaiter === waiter) {
                    askingWaiter = undefined;
                }
            }, { once: true });
            confirm(waiter.ask, linkedSignal(confirmation.signal, waiter.signal), answer => {
                if (askingWaiter === waiter) {
                    askingWaiter = undefined;
                }
                waiter.done(answer === "error"
                    ? "Your coding client could not ask the user to accept the pairing. Spotfire can still pair with the "
                        + "key in the development server's terminal, or with the pairing URL."
                    : "The user did not accept the pairing in the prompt. Spotfire can still pair with the key in the "
                        + "development server's terminal, or with the pairing URL: end your turn and wait for the user.");
            });
        }

        socket.on("error", error => logger.error("Relay socket error:", error.message));
        socket.on("close", () => {
            confirmation.abort();
            pairingRequests.delete(socket);
            clearTimeout(authenticationTimer);
            if (target === socket) {
                target = undefined;
                generation = undefined;
                failPending("Spotfire disconnected; request outcome is unknown. Do not retry mutations automatically.");
                if (test) {
                    closeTest();
                    logger.log("Spotfire disconnected while a test was open: its changes stay in the analysis. Undo them in Spotfire if you don't want them.");
                }
                toolsChanged();
                logger.log("Spotfire relay disconnected.");
                issuePairingKey();
            }
        });
        socket.on("message", data => {
            let message;
            try {
                message = JSON.parse(data.toString());
            } catch {
                socket.close(1008, "Invalid relay JSON.");
                return;
            }
            if (!message || typeof message !== "object") {
                socket.close(1008, "Invalid relay message.");
                return;
            }
            if (!authenticated && message.type === "resume" && message.version === 2 && !resumeAsked && !socketKey) {
                if (target) {
                    socket.close(1013, "Another analysis is connected.");
                    return;
                }
                resumeAsked = true;
                challenge = randomBytes(32).toString("base64url");
                socket.send(JSON.stringify({ type: "challenge", serverId: remembered.serverId, nonce: challenge }));
                return;
            }
            if (!authenticated && message.type === "proof" && challenge && !socketKey) {
                const nonce = challenge;
                challenge = undefined;
                const client = isOwnOrigin(message.origin)
                    ? remembered.verify(message.keyId, resumeText(remembered.serverId, nonce, message.origin), message.signature)
                    : undefined;
                if (!client) {
                    socket.send(JSON.stringify({ type: "proofRefused" }));
                    return;
                }
                logger.log("Spotfire paired with the key it was remembered with (%s).", client.label);
                pair(2);
                return;
            }
            if (!authenticated && message.type === "requestPairing" && message.version === 2 && !socketKey) {
                if (target) {
                    socket.close(1013, "Another analysis is connected.");
                    return;
                }
                const now = Date.now();
                keyRequests = keyRequests.filter(time => now - time < 60000);
                if (keyRequests.length >= maxKeyRequestsPerMinute) {
                    socket.close(1008, "Too many pairing requests. Try again in a minute.");
                    return;
                }
                keyRequests.push(now);
                socketKey = newPairingKey();
                // The request waits until the user answers it, or Spotfire closes it.
                clearTimeout(authenticationTimer);
                logger.log("Spotfire asks to pair. Enter this pairing key in Spotfire: %s", socketKey);
                void copyToClipboard(socketKey).then(copied => copied && logger.log("The pairing key is on the clipboard."));
                socket.send(JSON.stringify({ type: "pairingRequested" }));
                pairingRequests.set(socket, { askHost, askInCall });
                if (pairingRequests.size > maxPendingRequests) {
                    const [oldest] = pairingRequests.keys();
                    pairingRequests.delete(oldest);
                    oldest.close(1008, "A newer pairing request replaced this one.");
                }
                const waiting = [...waiters].find(waiter => waiter.ask);
                if (waiting) {
                    askInCall(waiting);
                } else {
                    for (const host of clients) {
                        if (host.getClientCapabilities()?.elicitation) {
                            askHost(host);
                        }
                    }
                    if (![...clients].some(host => host.getClientCapabilities()?.elicitation)) {
                        logger.log("No attached coding agent can confirm a pairing with a code (MCP elicitation): enter the key in Spotfire.");
                    }
                }
                return;
            }
            if (!authenticated && socketKey && message.type === "attach" && message.version === 2
                && !isKey(message.key, socketKey)) {
                const remaining = maxKeyTries - ++socketKeyTries;
                if (remaining > 0) {
                    socket.send(JSON.stringify({ type: "pairingRefused", remaining }));
                } else {
                    socket.close(1008, "Pairing refused.");
                }
                return;
            }
            if (!authenticated) {
                if (message.type !== "attach" || ![1, 2].includes(message.version)
                    || !(isKey(message.key, socketKey) || isKey(message.key, Date.now() < keyExpiresAt ? key : undefined))) {
                    socket.close(1008, "Pairing refused.");
                    if (key && Date.now() < keyExpiresAt && ++refusedPairings >= maxRefusedPairings) {
                        key = undefined;
                        clearTimeout(keyTimer);
                        logger.log("Pairing was refused %d times: this pairing URL no longer works. %s", refusedPairings,
                            values.dev && process.connected
                                ? "Press R here, or run `npm run dev:pair`, for a new URL."
                                : values.dev ? "Run `npm run dev:pair` for a new URL." : "Restart the relay for a new URL.");
                    }
                    return;
                }
                pair(message.version);
                return;
            }
            if (message.type === "toolsChanged" && generation && message.generation === generation) {
                toolsChanged();
                return;
            }
            if (message.type === "remember" && generation && message.generation === generation) {
                const client = remembered.add(message.keyId, message.publicKey, message.label);
                if (client) {
                    logger.log("Remembered this Spotfire (%s): it pairs without asking from now on. Forget it in Spotfire, "
                        + "in the development server's menu.", client.label);
                    socket.send(JSON.stringify({ type: "remembered", generation, keyId: client.keyId }));
                } else {
                    logger.error("Spotfire asked to be remembered with a key that is not valid.");
                }
                return;
            }
            const call = pending.get(message.id);
            if (!call || call.socket !== socket) {
                return;
            }
            if (call.generation !== undefined && message.generation !== call.generation) {
                socket.close(1008, "Stale relay attachment.");
                return;
            }
            clearTimeout(call.timer);
            pending.delete(message.id);
            if (message.type === "error") {
                call.reject(new Error(typeof message.error === "string" ? message.error : "C# relay request failed."));
            } else if (message.type === "result" && message.result && typeof message.result === "object") {
                call.resolve(message.result);
            } else {
                call.reject(new Error("Invalid C# relay response."));
            }
            if (call.method === "tools/call") {
                toolsChanged();
            }
        });
    });

    /** @param {StdioServerTransport} transport */
    async function connectClient(transport) {
        const mcp = new Server(
            { name: "spotfire-mods-dev-server", version },
            { capabilities: { tools: { listChanged: true } } }
        );
        mcp.onclose = () => {
            clients.delete(mcp);
            if (!values.dev) {
                // stop() ends an open test before it closes the connection to Spotfire.
                void stop();
            } else if (test?.client === mcp) {
                void endTest("the agent's MCP client disconnected");
            }
        };
        mcp.onerror = error => logger.error("MCP transport error:", error.message);
        mcp.oninitialized = () => {
            const info = mcp.getClientVersion();
            const confirms = Boolean(mcp.getClientCapabilities()?.elicitation);
            logger.log("MCP client %s: %s.", info ? `${info.name} ${info.version}` : "(unnamed)",
                confirms ? "it declares MCP elicitation, so it is asked to confirm pairings (not every client shows the prompt)"
                    : "no MCP elicitation, so pairing needs the key");
            // An agent that connects while Spotfire waits can still confirm the pairing.
            if (confirms) {
                // The MCP SDK ignores a cancellation of request id 0, so a prompt that is withdrawn must not be the first.
                mcp.ping().catch(() => {});
                for (const request of pairingRequests.values()) {
                    request.askHost(mcp);
                }
            }
        };
        clients.add(mcp);
        mcp.setRequestHandler(ListToolsRequestSchema, async (_request, extra) => {
            const listed = generation
                ? ListToolsResultSchema.parse(await forward("tools/list", {}, extra.signal)).tools : [];
            const documentTools = generation ? offered(listed) : [];
            if (documentTools.some(tool => tool.name === endTestTool.name || tool.name === waitTool.name)) {
                throw new McpError(ErrorCode.InternalError, "Document catalogue uses a name reserved by the relay.");
            }
            return { tools: [...(target ? [] : [waitTool]), ...documentTools, ...(testsAvailable ? [endTestTool] : [])] };
        });
        mcp.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
            if (request.params.name === waitTool.name) {
                return await waitForSpotfire(request.params.arguments, mcp, extra);
            }
            if (request.params.name === endTestTool.name) {
                return endTestResult(await endTest("the agent ended it"));
            }
            await checkCall(request.params.name, extra.signal);
            if (request.params.name === undoTools.ask && testsAvailable) {
                return await askAsTest(request.params, mcp, extra.signal);
            }
            return CallToolResultSchema.parse(await forward("tools/call", request.params, extra.signal));
        });
        try {
            await mcp.connect(transport);
        } catch (error) {
            clients.delete(mcp);
            throw error;
        }
    }

    /**
     * The document tools this server offers, from Spotfire's list, and which of them change the analysis: those
     * Spotfire doesn't mark read-only, except the mod development tools. A Spotfire that marks none is not filtered.
     * @param {{ name: string, annotations?: { readOnlyHint?: boolean } }[]} tools
     */
    function offered(tools) {
        const marked = tools.some(tool => typeof tool.annotations?.readOnlyHint === "boolean");
        if (!marked && tools.length > 0 && !allowChanges && changingTools === undefined) {
            logger.log("Spotfire doesn't say which of its tools change the analysis: offering them all.");
        }
        changingTools = new Map(tools.map(tool =>
            [tool.name, marked && tool.annotations?.readOnlyHint !== true && !modTools.has(tool.name)]));
        const names = new Set(tools.map(tool => tool.name));
        const couldTest = testsAvailable;
        testsAvailable = !allowChanges && Object.values(undoTools).every(name => names.has(name));
        if (testsAvailable && !couldTest) {
            logger.log("ask_spotfire runs as a test: its changes are undone when the test ends.");
        }
        if (allowChanges) {
            return tools;
        }
        return tools
            .filter(tool => !changingTools?.get(tool.name) || (testsAvailable && tool.name === undoTools.ask))
            .map(tool => tool.name === undoTools.ask
                ? { ...tool, description: `${tool.description ?? ""}\n\nOn this development server each call is a test: `
                    + "the assistant's changes stay in the analysis for you to inspect with the read-only tools until you "
                    + `call end_test, which undoes them, or until ${testMinutes} minutes pass, your MCP client disconnects `
                    + "or the server stops. A new ask_spotfire ends the open test first. Other tools that change the "
                    + "analysis stay unavailable during a test." }
                : tool);
    }

    /**
     * Refuses a tool that changes the analysis unless the server was started with --allow-changes, also when the
     * caller never listed the tools; says so in the dev terminal either way. ask_spotfire passes when it runs as a test.
     * @param {string} name
     * @param {AbortSignal} signal
     */
    async function checkCall(name, signal) {
        if (allowChanges) {
            if (changingTools?.get(name)) {
                logger.log("Spotfire tool %s called: it changes the open analysis.", name);
            }
            return;
        }
        if ((changingTools === undefined || !changingTools.has(name)) && generation) {
            offered(ListToolsResultSchema.parse(await forward("tools/list", {}, signal)).tools);
        }
        if (!changingTools?.get(name) || (testsAvailable && name === undoTools.ask)) {
            return;
        }
        logger.log("Refused Spotfire tool %s: it changes the open analysis. Start with `npm run dev -- --allow-changes` to allow it.", name);
        throw new McpError(ErrorCode.InvalidRequest,
            `${name} changes the open analysis for good, so this development server doesn't offer it. The user can `
            + "allow such tools by starting it with `npm run dev -- --allow-changes`.");
    }

    /**
     * ask_spotfire as a test: notes the analysis's undo state, runs the assistant's turn and leaves its changes open
     * until the test ends. A test still open is ended first.
     * @param {{ name: string, arguments?: Record<string, unknown> }} params
     * @param {Server} client
     * @param {AbortSignal} signal
     */
    async function askAsTest(params, client, signal) {
        if (test) {
            const ended = await endTest("a new ask_spotfire started");
            if (!ended.undone) {
                throw new McpError(ErrorCode.InvalidRequest,
                    `The open test's changes could not be undone, so ask_spotfire was not sent: ${ended.message} Ask the user what to do.`);
            }
        }
        const noted = CallToolResultSchema.parse(await forward("tools/call", { name: undoTools.get, arguments: {} }, signal));
        const state = /** @type {{ undoState?: unknown } | undefined} */ (noted.structuredContent)?.undoState;
        if (noted.isError || typeof state !== "string") {
            throw new McpError(ErrorCode.InternalError,
                `Could not note the analysis's undo state, so ask_spotfire was not sent: ${textOf(noted) || "no undo state"}`);
        }
        try {
            const result = CallToolResultSchema.parse(await forward("tools/call", params, signal));
            openTest(state, client);
            return {
                ...result,
                content: [...result.content, {
                    type: "text",
                    text: `This was a test: the changes stay in the analysis until you call end_test, which undoes them `
                        + `(or ${testMinutes} minutes pass). Inspect them with the read-only tools first.`
                }]
            };
        } catch (error) {
            // The turn may have changed the analysis before it failed or timed out: undo whatever it did.
            openTest(state, client);
            throw error;
        }
    }

    /**
     * @param {string} state
     * @param {Server} client
     */
    function openTest(state, client) {
        const reminder = setInterval(() => logger.log(
            "A test is still open: the analysis has the assistant's test changes. If you edit the analysis now, they "
            + "can't be undone automatically.%s", values.dev && process.connected ? " Press K to keep them." : ""), 2 * 60 * 1000);
        const timer = setTimeout(() => void endTest(`${testMinutes} minutes passed`), testMinutes * 60 * 1000);
        reminder.unref();
        timer.unref();
        test = { state, client, timer, reminder };
        logger.log("Test opened by ask_spotfire: the analysis has the assistant's changes until the agent ends the test "
            + "or %d minutes pass; then they are undone. Don't edit the analysis meanwhile, or they can't be undone "
            + "automatically.%s", testMinutes, values.dev && process.connected ? " Press K to keep them." : "");
    }

    function closeTest() {
        if (test) {
            clearTimeout(test.timer);
            clearInterval(test.reminder);
            test = undefined;
        }
    }

    function keepTest() {
        if (!test) {
            logger.log("No test is open.");
            return;
        }
        closeTest();
        logger.log("Kept the test changes: they stay in the analysis.");
    }

    /**
     * Undoes the open test's changes through Spotfire's undo_to_state.
     * @param {string} reason
     * @returns {Promise<{ undone: boolean, message: string, notUndone?: string[], none?: boolean }>}
     */
    async function endTest(reason) {
        if (!test) {
            return { undone: false, none: true, message: "No test is open." };
        }
        const { state } = test;
        closeTest();
        try {
            const result = CallToolResultSchema.parse(await forward("tools/call",
                { name: undoTools.undo, arguments: { state } }, new AbortController().signal));
            const message = textOf(result);
            if (result.isError) {
                logger.log("Test ended (%s), but its changes could not be undone: %s Undo them in Spotfire if you don't want them.", reason, message);
                return { undone: false, message };
            }
            const notUndone = /** @type {{ notUndone?: unknown } | undefined} */ (result.structuredContent)?.notUndone;
            const left = Array.isArray(notUndone) ? notUndone.map(String) : [];
            logger.log(left.length
                ? `Test ended (${reason}): its changes are undone, except: ${left.join(", ")}.`
                : `Test ended (${reason}): its changes are undone.`);
            return { undone: true, message, notUndone: left };
        } catch (error) {
            const message = /** @type {Error} */ (error).message;
            logger.log("Test ended (%s), but its changes could not be undone: %s Undo them in Spotfire if you don't want them.", reason, message);
            return { undone: false, message };
        }
    }

    /** @param {{ undone: boolean, message: string, notUndone?: string[], none?: boolean }} ended */
    function endTestResult(ended) {
        return {
            content: [{ type: "text", text: ended.none ? "No test is open." : ended.message }],
            structuredContent: { undone: ended.undone, notUndone: ended.notUndone ?? [] },
            isError: !ended.undone && !ended.none
        };
    }

    /** @param {{ content?: { type: string, text?: string }[] }} result */
    function textOf(result) {
        return (result.content ?? []).filter(c => c.type === "text").map(c => c.text).join(" ").trim();
    }

    /**
     * Spotfire runs one relay request at a time and refuses the next while one runs ("Another relay request is
     * running"), and coding clients send tool calls in parallel. Requests wait their turn here instead: each is sent
     * when the one before it has finished, and its timeout starts when it is sent.
     */
    let queueTail = Promise.resolve();
    let queued = 0;

    /**
     * @param {string} method
     * @param {Record<string, unknown>} params
     * @param {AbortSignal} signal
     * @returns {Promise<unknown>}
     */
    async function forward(method, params, signal) {
        if (!target || target.readyState !== WebSocket.OPEN) {
            throw new McpError(ErrorCode.InternalError, "No Spotfire analysis is connected.");
        }
        if (!generation) {
            throw new McpError(ErrorCode.InternalError, "Reconnect Spotfire using relay protocol version 2 for document tools.");
        }
        if (signal.aborted) {
            throw new McpError(ErrorCode.InternalError, "Relay request already cancelled.");
        }
        if (queued >= 16) {
            throw new McpError(ErrorCode.InternalError, "Too many pending relay requests.");
        }
        queued++;
        const previous = queueTail;
        /** @type {() => void} */
        let release = () => {};
        queueTail = new Promise(resolve => (release = resolve));
        try {
            await new Promise((resolve, reject) => {
                const cancelled = () => reject(new McpError(ErrorCode.InternalError,
                    "Relay request cancelled before it was sent; the analysis is unchanged."));
                const waited = setTimeout(() => reject(new McpError(ErrorCode.InternalError,
                    "Spotfire was busy with other relay requests for too long; this one was not sent.")), timeout);
                signal.addEventListener("abort", cancelled, { once: true });
                previous.then(() => {
                    clearTimeout(waited);
                    signal.removeEventListener("abort", cancelled);
                    resolve(undefined);
                });
            });
            return await send(method, params, signal);
        } finally {
            queued--;
            release();
        }
    }

    /**
     * @param {string} method
     * @param {Record<string, unknown>} params
     * @param {AbortSignal} signal
     * @returns {Promise<unknown>}
     */
    async function send(method, params, signal) {
        const socket = target;
        if (!socket || socket.readyState !== WebSocket.OPEN) {
            throw new McpError(ErrorCode.InternalError, "No Spotfire analysis is connected.");
        }
        if (!generation) {
            throw new McpError(ErrorCode.InternalError, "Reconnect Spotfire using relay protocol version 2 for document tools.");
        }
        if (signal.aborted) {
            throw new McpError(ErrorCode.InternalError, "Relay request already cancelled.");
        }
        const nonce = randomUUID();
        const attachment = generation;
        const message = JSON.stringify({ type: "request", generation: attachment, id: nonce, method, params });
        if (Buffer.byteLength(message) > 64 * 1024) {
            throw new McpError(ErrorCode.InvalidParams, "Relay request exceeds 64 KiB.");
        }
        /** @type {() => void} */
        let abort;
        return await new Promise((resolve, reject) => {
            /** @param {string} message */
            const finishWithError = message => {
                if (!pending.has(nonce)) {
                    return;
                }
                clearTimeout(pending.get(nonce)?.timer);
                pending.delete(nonce);
                if (socket.readyState === WebSocket.OPEN) {
                    socket.send(JSON.stringify({ type: "cancel", generation: attachment, id: nonce }));
                }
                reject(new Error(message));
            };
            const timer = setTimeout(() => finishWithError("C# relay request timed out; mutation outcome is unknown. Do not retry automatically."), timeout);
            abort = () => finishWithError("Relay request cancelled; mutation outcome must be checked before retrying.");
            pending.set(nonce, { socket, generation: attachment, method, resolve, reject, timer });
            signal.addEventListener("abort", abort, { once: true });
            logger.log("Relaying %s: %s", method, nonce);
            socket.send(message, error => {
                if (error) {
                    finishWithError("Could not send the relay request.");
                }
            });
        }).finally(() => signal.removeEventListener("abort", abort));
    }

    try {
        await new Promise((resolve, reject) => {
            http.once("listening", resolve);
            // With retryPort, the server moves to a free port when its port is taken; that error isn't the end.
            const failed = (/** @type {NodeJS.ErrnoException} */ error) => {
                if (retryPort && error.code === "EADDRINUSE") {
                    http.once("error", failed);
                } else {
                    reject(error);
                }
            };
            http.once("error", failed);
        });
        if (values.dev) {
            const address = http.address();
            closeLocal = await localMcp.listen(values.root, {
                connected: async socket => {
                    const transport = new StdioServerTransport(socket, socket);
                    attachedClients++;
                    logger.log("An MCP client attached (%d attached).", attachedClients);
                    socket.once("close", () => {
                        attachedClients--;
                        logger.log("An MCP client detached (%d attached).", attachedClients);
                        void transport.close();
                    });
                    await connectClient(transport);
                },
                control,
                details: { httpPort: address && typeof address !== "string" ? address.port : 0, devPid }
            }, logger);
        } else {
            await connectClient(new StdioServerTransport());
        }
        issuePairingKey();
        if (origins.length) {
            logger.log("Allowed browser origins: %s", origins.join(", "));
        }
        logger.log(allowChanges
            ? "Spotfire tools that change the open analysis are offered (--allow-changes)."
            : "Spotfire tools that change the open analysis are not offered; start with --allow-changes to offer them.");
    } catch (error) {
        await stop();
        throw error;
    }
}

main().catch(error => {
    logger.error("Relay startup failed:", error.message);
    process.exitCode = 1;
    // The IPC channel to dev.js would keep this process alive, and dev.js would not notice.
    if (process.connected) {
        process.disconnect();
    }
});
