#!/usr/bin/env node

/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

//@ts-check

const { Console } = require("node:console");
const { randomBytes, randomUUID, timingSafeEqual } = require("node:crypto");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ListToolsRequestSchema, CallToolRequestSchema, ReadResourceRequestSchema, McpError, ErrorCode } = require("@modelcontextprotocol/sdk/types.js");
const { WebSocketServer, WebSocket } = require("ws");
const devServer = require("./server");

const resourceUri = "spotfire-relay://spike/probe";
const logger = new Console({ stdout: process.stderr, stderr: process.stderr });

async function main() {
    const { values } = parseArgs({
        options: {
            root: { type: "string", default: "." },
            port: { type: "string", default: "8090" },
            origin: { type: "string", multiple: true },
            "connection-file": { type: "string" },
            timeout: { type: "string", default: "10000" }
        }
    });
    const port = Number(values.port);
    const timeout = Number(values.timeout);
    if (!Number.isInteger(port) || port < 0 || port > 65535
        || !Number.isInteger(timeout) || timeout < 1 || timeout > 60000
        || !values.origin?.length) {
        throw new Error("Specify --origin <Spotfire browser origin> (repeatable), --port 0..65535 and --timeout 1..60000 ms.");
    }
    const origins = values.origin;
    const connectionFile = values["connection-file"];
    if (connectionFile !== undefined) {
        const relative = path.relative(path.resolve(values.root), path.resolve(connectionFile));
        if (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
            throw new Error("--connection-file must be outside the served root.");
        }
    }

    const key = randomBytes(32).toString("hex");
    const http = devServer.start({
        root: values.root, port, host: "127.0.0.1", open: false,
        retryPort: false, logger
    });
    const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
    /** @type {import("ws").WebSocket | undefined} */
    let target;
    /** @type {Map<string, {socket: import("ws").WebSocket, resolve: (value: string) => void, reject: (error: Error) => void, timer: NodeJS.Timeout}>} */
    const pending = new Map();
    const mcp = new Server(
        { name: "spotfire-mods-relay-spike", version: "0.1.0" },
        { capabilities: { resources: {}, tools: {} } }
    );
    let stopping = false;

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
        failPending("Relay stopped.");
        for (const socket of sockets.clients) {
            socket.terminate();
        }
        sockets.close();
        http.close();
        await mcp.close();
    }

    mcp.onclose = () => { void stop(); };
    mcp.onerror = error => logger.error("MCP transport error:", error.message);
    process.stdin.once("end", () => { void stop(); });
    process.once("SIGINT", () => { void stop(); });
    process.once("SIGTERM", () => { void stop(); });

    http.on("upgrade", (request, socket, head) => {
        if (request.url !== "/mcp-relay") {
            return;
        }
        if (!origins.includes(request.headers.origin || "")) {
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
                failPending("Spotfire disconnected; probe outcome is unknown.");
                logger.log("Spotfire relay disconnected.");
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
                const expected = Buffer.from(key);
                if (message.type !== "attach" || message.version !== 1
                    || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
                    socket.close(1008, "Pairing refused.");
                    return;
                }
                if (target) {
                    socket.close(1013, "Another analysis is connected.");
                    return;
                }
                authenticated = true;
                clearTimeout(authenticationTimer);
                target = socket;
                socket.send(JSON.stringify({ type: "attached", version: 1 }));
                logger.log("Spotfire relay connected.");
                return;
            }
            const call = pending.get(message.id);
            if (!call || call.socket !== socket) {
                return;
            }
            clearTimeout(call.timer);
            pending.delete(message.id);
            if (message.type === "error") {
                call.reject(new Error(typeof message.error === "string" ? message.error : "C# probe failed."));
            } else if (message.type === "result"
                && message.result?.nonce === message.id
                && typeof message.result.clientType === "string"
                && typeof message.result.documentViewId === "string"
                && typeof message.result.receivedAt === "string") {
                logger.log("C# probe completed: %s", message.id);
                call.resolve(JSON.stringify(message.result));
            } else {
                call.reject(new Error("Invalid C# probe response."));
            }
        });
    });

    mcp.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({ resourceTemplates: [] }));
    mcp.setRequestHandler(ListToolsRequestSchema, async () => ({
        tools: [{
            name: "relay_probe",
            description: "Diagnostic spike only: send a nonce through the paired Spotfire browser to C# and return its receipt. Does not modify the analysis.",
            inputSchema: { type: "object", properties: {}, additionalProperties: false },
            annotations: { readOnlyHint: true, destructiveHint: false }
        }]
    }));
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
        if (request.params.name !== "relay_probe" || Object.keys(request.params.arguments || {}).length !== 0) {
            throw new McpError(ErrorCode.InvalidParams, "Expected relay_probe with no arguments.");
        }
        const text = await probe(extra.signal);
        return { content: [{ type: "text", text }] };
    });

    /** @param {AbortSignal} signal */
    async function probe(signal) {
        const socket = target;
        if (!socket || socket.readyState !== WebSocket.OPEN) {
            throw new McpError(ErrorCode.InternalError, "No Spotfire analysis is connected.");
        }
        if (pending.size >= 16) {
            throw new McpError(ErrorCode.InternalError, "Too many pending probes.");
        }
        const nonce = randomUUID();
        /** @type {() => void} */
        let abort;
        return await new Promise((resolve, reject) => {
            /** @param {string} message */
            const finishWithError = message => {
                clearTimeout(pending.get(nonce)?.timer);
                pending.delete(nonce);
                reject(new Error(message));
            };
            const timer = setTimeout(() => finishWithError("C# relay probe timed out."), timeout);
            abort = () => finishWithError("Relay probe cancelled.");
            pending.set(nonce, { socket, resolve, reject, timer });
            signal.addEventListener("abort", abort, { once: true });
            logger.log("Relaying probe: %s", nonce);
            socket.send(JSON.stringify({ type: "probe", id: nonce, nonce }), error => {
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
        const address = http.address();
        if (!address || typeof address === "string") {
            throw new Error("No TCP address for relay.");
        }
        const connectionUrl = `http://127.0.0.1:${address.port}/#key=${key}`;
        if (connectionFile !== undefined) {
            await writeFile(connectionFile, `${connectionUrl}\n`, { encoding: "utf8", mode: 0o600 });
            logger.log("Pairing URL written to %s", connectionFile);
        }
        logger.log("Connect Spotfire to %s", connectionUrl);
        logger.log("Allowed browser origins: %s", origins.join(", "));
        await mcp.connect(new StdioServerTransport());
    } catch (error) {
        await stop();
        throw error;
    }
}

main().catch(error => {
    logger.error("Relay startup failed:", error.message);
    process.exitCode = 1;
});
