#!/usr/bin/env node

/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

//@ts-check

const { Console } = require("node:console");
const { randomBytes, randomUUID, timingSafeEqual, createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ListToolsResultSchema, CallToolRequestSchema, CallToolResultSchema, ReadResourceRequestSchema, McpError, ErrorCode } = require("@modelcontextprotocol/sdk/types.js");
const { WebSocketServer, WebSocket } = require("ws");
const devServer = require("./server");
const localMcp = require("./local-mcp");
const { spawn } = require("node:child_process");

const resourceUri = "spotfire-relay://spike/probe";
const logger = new Console({ stdout: process.stderr, stderr: process.stderr });
const pairingLifetime = 5 * 60 * 1000;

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
            pair: { type: "boolean", default: false }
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
    const port = Number(values.port ?? (values.dev ? "0" : "8090"));
    const timeout = Number(values.timeout);
    if (!Number.isInteger(port) || port < 0 || port > 65535
        || !Number.isInteger(timeout) || timeout < 1 || timeout > 600000) {
        throw new Error("Specify --port 0..65535 and --timeout 1..600000 ms.");
    }
    const origins = values.origin || [];
    if (values.dev) {
        // Before serving, so a duplicate does not print a URL of its own.
        await localMcp.assertNotRunning(values.root);
    }
    const http = devServer.start({
        root: values.root, port, host: "127.0.0.1", open: false,
        retryPort: false, logger, mcpRelay: true, ignoreNodeModules: values.dev
    });
    const sockets = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
    /** @type {import("ws").WebSocket | undefined} */
    let target;
    /** @type {string | undefined} */
    let generation;
    /** @type {Map<string, {socket: import("ws").WebSocket, generation?: string, method?: string, resolve: (value: unknown) => void, reject: (error: Error) => void, timer: NodeJS.Timeout}>} */
    const pending = new Map();
    /** @type {Set<Server>} */
    const clients = new Set();
    /** @type {(() => void) | undefined} */
    let closeLocal;
    let stopping = false;
    /** @type {string | undefined} */
    let key;
    let keyExpiresAt = 0;
    /** @type {NodeJS.Timeout | undefined} */
    let keyTimer;
    /** @type {(() => void) | undefined} */
    let updateManifest;
    http.on("developmentFilesChanged", () => updateManifest?.());

    function issuePairingKey() {
        if (stopping || target) {
            return undefined;
        }
        const address = http.address();
        if (!address || typeof address === "string") {
            throw new Error("No TCP address for relay.");
        }
        clearTimeout(keyTimer);
        key = randomBytes(32).toString("hex");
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
        const url = `http://127.0.0.1:${address.port}/#key=${key}`;
        logger.log("Connect Spotfire to %s", url);
        void copyToClipboard(url).then(copied => copied && logger.log("The pairing URL is on the clipboard."));
        return url;
    }

    /** @param {string} filename */
    function manifestState(filename) {
        try {
            const stat = fs.statSync(filename);
            if (stat.size > 1024 * 1024) {
                throw new Error("Manifest exceeds 1 MiB.");
            }
            const content = fs.readFileSync(filename, "utf8");
            JSON.parse(content);
            return { state: "present", revision: createHash("sha256").update(content).digest("hex") };
        } catch (error) {
            if (error instanceof Error && "code" in error && error.code === "ENOENT") {
                return { state: "missing" };
            }
            return { state: "invalid", error: error instanceof Error ? error.message : "Could not read manifest." };
        }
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
        closeLocal?.();
        failPending("Relay stopped.");
        for (const socket of sockets.clients) {
            socket.terminate();
        }
        sockets.close();
        http.close();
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
                        : "not connected; pairing URL expired (run `npm run dev:pair` for a new one)"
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
    sockets.on("connection", socket => {
        let authenticated = false;
        const authenticationTimer = setTimeout(() => socket.close(1008, "Pairing timed out."), 5000);
        socket.on("error", error => logger.error("Relay socket error:", error.message));
        socket.on("close", () => {
            clearTimeout(authenticationTimer);
            if (target === socket) {
                target = undefined;
                generation = undefined;
                updateManifest = undefined;
                failPending("Spotfire disconnected; request outcome is unknown. Do not retry mutations automatically.");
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
            if (!authenticated) {
                const supplied = typeof message.key === "string" ? Buffer.from(message.key) : Buffer.alloc(0);
                const expected = key && Date.now() < keyExpiresAt ? Buffer.from(key) : Buffer.alloc(0);
                if (message.type !== "attach" || ![1, 2].includes(message.version)
                    || !expected.length || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
                    socket.close(1008, "Pairing refused.");
                    return;
                }
                if (target) {
                    socket.close(1013, "Another analysis is connected.");
                    return;
                }
                let filename;
                if (message.developmentConnection !== undefined) {
                    if (message.version !== 2 || message.developmentConnection !== 1
                        || typeof message.manifestPath !== "string"
                        || !message.manifestPath.startsWith("/")
                        || !message.manifestPath.endsWith("/mod-manifest.json")) {
                        socket.close(1008, "Invalid development connection.");
                        return;
                    }
                    try {
                        const manifestPath = decodeURIComponent(message.manifestPath);
                        const root = path.resolve(values.root);
                        filename = path.resolve(root, `.${manifestPath}`);
                        const relative = path.relative(root, filename);
                        if (/[\\?#]/.test(manifestPath) || relative === ".."
                            || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
                            throw new Error("Manifest must be inside the served root.");
                        }
                    } catch {
                        socket.close(1008, "Invalid manifest path.");
                        return;
                    }
                }
                key = undefined;
                clearTimeout(keyTimer);
                authenticated = true;
                clearTimeout(authenticationTimer);
                target = socket;
                generation = message.version === 2 ? randomUUID() : undefined;
                const manifest = filename ? manifestState(filename) : undefined;
                socket.send(JSON.stringify({ type: "attached", version: message.version, generation, manifest }));
                if (filename) {
                    let previous = JSON.stringify(manifest);
                    updateManifest = () => {
                        const manifest = manifestState(filename);
                        const next = JSON.stringify(manifest);
                        if (next !== previous && socket.readyState === WebSocket.OPEN) {
                            previous = next;
                            socket.send(JSON.stringify({ type: "manifestChanged", generation, manifest }));
                        }
                    };
                }
                toolsChanged();
                logger.log("Spotfire relay connected.");
                return;
            }
            if (message.type === "toolsChanged" && generation && message.generation === generation) {
                toolsChanged();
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
            } else if (call.method && message.type === "result"
                && message.result && typeof message.result === "object") {
                call.resolve(message.result);
            } else if (!call.method && message.type === "result"
                && message.result?.nonce === message.id
                && typeof message.result.clientType === "string"
                && typeof message.result.documentViewId === "string"
                && typeof message.result.receivedAt === "string") {
                logger.log("C# probe completed: %s", message.id);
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
            { name: "spotfire-mods-relay-spike", version: "0.1.0" },
            { capabilities: { resources: {}, tools: { listChanged: true } } }
        );
        mcp.onclose = () => {
            clients.delete(mcp);
            if (!values.dev) {
                void stop();
            }
        };
        mcp.onerror = error => logger.error("MCP transport error:", error.message);
        clients.add(mcp);
        mcp.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({ resourceTemplates: [] }));
        mcp.setRequestHandler(ListToolsRequestSchema, async (_request, extra) => {
            const documentTools = generation
                ? ListToolsResultSchema.parse(await forward("tools/list", {}, extra.signal)).tools : [];
            if (documentTools.some(tool => tool.name === "relay_probe")) {
                throw new McpError(ErrorCode.InternalError, "Document catalogue uses the reserved relay_probe name.");
            }
            return { tools: [...documentTools, {
                name: "relay_probe",
                description: "Diagnostic spike only: send a nonce through the paired Spotfire browser to C# and return its receipt. Does not modify the analysis.",
                inputSchema: { type: "object", properties: {}, additionalProperties: false },
                annotations: { readOnlyHint: true, destructiveHint: false }
            }] };
        });
        mcp.setRequestHandler(ListResourcesRequestSchema, async () => ({
            resources: [{
                uri: resourceUri, name: "Spotfire relay probe",
                description: "Spike only: round trip through the browser to the C# backend.",
                mimeType: "application/json"
            }]
        }));
        mcp.setRequestHandler(ReadResourceRequestSchema, async (request, extra) => {
            if (request.params.uri !== resourceUri) {
                throw new McpError(ErrorCode.InvalidParams, "Unknown relay resource.");
            }
            const text = await probe(extra.signal);
            return { contents: [{ uri: resourceUri, mimeType: "application/json", text }] };
        });
        mcp.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
            if (request.params.name !== "relay_probe") {
                return CallToolResultSchema.parse(await forward("tools/call", request.params, extra.signal));
            }
            if (Object.keys(request.params.arguments || {}).length !== 0) {
                throw new McpError(ErrorCode.InvalidParams, "Expected relay_probe with no arguments.");
            }
            const text = await probe(extra.signal);
            return { content: [{ type: "text", text }] };
        });
        try {
            await mcp.connect(transport);
        } catch (error) {
            clients.delete(mcp);
            throw error;
        }
    }

    /** @param {AbortSignal} signal */
    async function probe(signal) {
        return JSON.stringify(await forward(undefined, {}, signal));
    }

    /**
     * @param {string | undefined} method
     * @param {Record<string, unknown>} params
     * @param {AbortSignal} signal
     * @returns {Promise<unknown>}
     */
    async function forward(method, params, signal) {
        const socket = target;
        if (!socket || socket.readyState !== WebSocket.OPEN) {
            throw new McpError(ErrorCode.InternalError, "No Spotfire analysis is connected.");
        }
        if (method && !generation) {
            throw new McpError(ErrorCode.InternalError, "Reconnect Spotfire using relay protocol version 2 for document tools.");
        }
        if (signal.aborted) {
            throw new McpError(ErrorCode.InternalError, "Relay request already cancelled.");
        }
        if (pending.size >= 16) {
            throw new McpError(ErrorCode.InternalError, "Too many pending relay requests.");
        }
        const nonce = randomUUID();
        const attachment = method ? generation : undefined;
        const message = JSON.stringify(method
            ? { type: "request", generation: attachment, id: nonce, method, params }
            : { type: "probe", id: nonce, nonce });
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
                if (attachment && socket.readyState === WebSocket.OPEN) {
                    socket.send(JSON.stringify({ type: "cancel", generation: attachment, id: nonce }));
                }
                reject(new Error(message));
            };
            const timer = setTimeout(() => finishWithError("C# relay request timed out; mutation outcome is unknown. Do not retry automatically."), timeout);
            abort = () => finishWithError("Relay request cancelled; mutation outcome must be checked before retrying.");
            pending.set(nonce, { socket, generation: attachment, method, resolve, reject, timer });
            signal.addEventListener("abort", abort, { once: true });
            logger.log("Relaying %s: %s", method || "probe", nonce);
            socket.send(message, error => {
                if (error) {
                    finishWithError("Could not send relay probe.");
                }
            });
        }).finally(() => signal.removeEventListener("abort", abort));
    }

    try {
        await new Promise((resolve, reject) => {
            http.once("listening", resolve);
            http.once("error", reject);
        });
        if (values.dev) {
            const address = http.address();
            closeLocal = await localMcp.listen(values.root, {
                connected: async socket => {
                    const transport = new StdioServerTransport(socket, socket);
                    socket.once("close", () => { void transport.close(); });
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
