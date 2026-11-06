/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { writeFile } from "node:fs/promises";
import http, { type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from "node:http";
import https from "node:https";
import { SseParser } from "./sse.js";
import type { TrajectoryEntry, TrajectoryLog } from "./types.js";

export interface McpProxyOptions {
    upstreamUrl: string;
    /** Sent upstream as a Bearer token. Never written to the log. */
    upstreamToken?: string;
    port: number;
    host?: string;
    logPath?: string;
    /** Only these tools are listed to the agent and forwarded; calls to others get a tool error. All when unset. */
    allowedTools?: string[] | null;
    /** Called when a tool call gets its response. */
    onCall?: (entry: TrajectoryEntry) => void;
}

export interface McpProxy {
    /** URL the agent connects to: same path as the upstream URL. */
    url: string;
    log(): TrajectoryLog;
    stop(): Promise<TrajectoryLog>;
}

interface PendingRequest {
    method: string;
    entry: TrajectoryEntry | null;
    startedMs: number;
}

const HOP_BY_HOP = new Set([
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "host",
    "content-length",
    "accept-encoding"
]);

/** A logging reverse proxy for the MCP Streamable HTTP transport. */
export async function startMcpProxy(opts: McpProxyOptions): Promise<McpProxy> {
    const upstream = new URL(opts.upstreamUrl);
    const host = opts.host ?? "127.0.0.1";
    const log: TrajectoryLog = {
        upstreamUrl: opts.upstreamUrl,
        startedAt: new Date().toISOString(),
        stoppedAt: null,
        initializeSeen: false,
        listedTools: null,
        calls: [],
        methodCounts: {},
        httpErrors: []
    };
    const pending = new Map<string, PendingRequest>();
    const listed = new Set<string>();

    const key = (session: string | null, id: string | number) => `${session ?? ""}\u0000${typeof id}:${id}`;

    function onRequestMessage(msg: unknown, session: string | null): void {
        if (!isObject(msg) || typeof msg.method !== "string") {
            return;
        }
        log.methodCounts[msg.method] = (log.methodCounts[msg.method] ?? 0) + 1;
        if (msg.id === undefined || msg.id === null) {
            return;
        }
        const id = msg.id as string | number;
        let entry: TrajectoryEntry | null = null;
        if (msg.method === "tools/call") {
            const params = isObject(msg.params) ? msg.params : {};
            entry = {
                seq: log.calls.length + 1,
                sessionId: session,
                requestId: id,
                tool: typeof params.name === "string" ? params.name : "",
                arguments: params.arguments ?? null,
                requestAt: new Date().toISOString(),
                responseAt: null,
                durationMs: null,
                result: null,
                isError: null,
                rpcError: null
            };
            log.calls.push(entry);
        }
        pending.set(key(session, id), { method: msg.method, entry, startedMs: Date.now() });
    }

    function onResponseMessage(msg: unknown, session: string | null): void {
        if (!isObject(msg) || msg.id === undefined || msg.id === null || "method" in msg) {
            return;
        }
        const k = key(session, msg.id as string | number);
        const req = pending.get(k);
        if (!req) {
            return;
        }
        pending.delete(k);
        const error = isObject(msg.error) ? msg.error : null;
        if (req.method === "initialize" && !error) {
            log.initializeSeen = true;
        }
        if (req.method === "tools/list" && !error && isObject(msg.result) && Array.isArray(msg.result.tools)) {
            for (const tool of msg.result.tools) {
                if (isObject(tool) && typeof tool.name === "string") {
                    listed.add(tool.name);
                }
            }
            log.listedTools = [...listed].sort();
        }
        if (req.entry) {
            req.entry.responseAt = new Date().toISOString();
            req.entry.durationMs = Date.now() - req.startedMs;
            if (error) {
                req.entry.rpcError = {
                    code: typeof error.code === "number" ? error.code : 0,
                    message: typeof error.message === "string" ? error.message : "",
                    data: error.data
                };
            } else {
                req.entry.result = msg.result ?? null;
                req.entry.isError = isObject(msg.result) && msg.result.isError === true;
            }
            opts.onCall?.(req.entry);
        }
    }

    const forEachMessage = (body: unknown, fn: (m: unknown) => void) =>
        Array.isArray(body) ? body.forEach(fn) : fn(body);
    const allowed = opts.allowedTools ? new Set(opts.allowedTools) : null;

    /** Removes the tools the agent may not use from a `tools/list` response. */
    const filterToolList = (msg: unknown): unknown => {
        if (!allowed || !isObject(msg) || !isObject(msg.result) || !Array.isArray(msg.result.tools)) {
            return msg;
        }
        const tools = msg.result.tools.filter((t) => isObject(t) && typeof t.name === "string" && allowed.has(t.name));
        return { ...msg, result: { ...msg.result, tools } };
    };

    /** Answers a call of a tool the agent may not use, as Spotfire answers a tool error, without forwarding it. */
    function refuseCall(msg: Record<string, unknown>, session: string | null, res: ServerResponse): void {
        const name = isObject(msg.params) ? String(msg.params.name) : "";
        const reply = {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
                content: [
                    {
                        type: "text",
                        text: `The tool ${name} is not available in this evaluation: it would change the shared analysis.`
                    }
                ],
                isError: true
            }
        };
        onResponseMessage(reply, session);
        const headers: http.OutgoingHttpHeaders = { "content-type": "application/json" };
        if (session) {
            headers["mcp-session-id"] = session;
        }
        res.writeHead(200, headers);
        res.end(JSON.stringify(reply));
    }

    async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = await readBody(req);
        // Requests and their responses share the request's session id; initialize has none on either side.
        const session = headerValue(req.headers, "mcp-session-id");
        let parsed: unknown = undefined;
        if (req.method === "POST" && body.length > 0) {
            try {
                parsed = JSON.parse(body.toString("utf8"));
                forEachMessage(parsed, (m) => onRequestMessage(m, session));
            } catch {
                // Not JSON: forward unchanged and let the server reject it.
            }
        }
        if (
            allowed &&
            isObject(parsed) &&
            parsed.method === "tools/call" &&
            isObject(parsed.params) &&
            !allowed.has(String(parsed.params.name))
        ) {
            refuseCall(parsed, session, res);
            return;
        }
        const listsTools = allowed !== null && isObject(parsed) && parsed.method === "tools/list";

        const target = new URL(req.url ?? "/", upstream);
        const headers: http.OutgoingHttpHeaders = {};
        for (const [name, value] of Object.entries(req.headers)) {
            if (!HOP_BY_HOP.has(name) && value !== undefined) {
                headers[name] = value;
            }
        }
        if (opts.upstreamToken) {
            headers["authorization"] = `Bearer ${opts.upstreamToken}`;
        }
        if (body.length > 0) {
            headers["content-length"] = String(body.length);
        }

        const client = target.protocol === "https:" ? https : http;
        const upstreamReq = client.request(target, { method: req.method, headers }, (upRes) => {
            const outHeaders: http.OutgoingHttpHeaders = {};
            for (const [name, value] of Object.entries(upRes.headers)) {
                if (!HOP_BY_HOP.has(name) && value !== undefined) {
                    outHeaders[name] = value;
                }
            }
            const contentType = (upRes.headers["content-type"] ?? "").toLowerCase();
            res.writeHead(upRes.statusCode ?? 502, upRes.statusMessage, outHeaders);
            res.flushHeaders();

            if (listsTools && contentType.includes("text/event-stream")) {
                // Buffered, so the list can be filtered before the agent sees it.
                const events: string[] = [];
                const parser = new SseParser((e) => {
                    try {
                        const message: unknown = JSON.parse(e.data);
                        const filtered = Array.isArray(message) ? message.map(filterToolList) : filterToolList(message);
                        forEachMessage(filtered, (m) => onResponseMessage(m, session));
                        events.push(`event: message\ndata: ${JSON.stringify(filtered)}\n\n`);
                    } catch {
                        events.push(`event: message\ndata: ${e.data}\n\n`);
                    }
                });
                upRes.setEncoding("utf8");
                upRes.on("data", (chunk: string) => parser.push(chunk));
                upRes.on("end", () => {
                    parser.end();
                    res.end(events.join(""));
                });
            } else if (contentType.includes("text/event-stream")) {
                const parser = new SseParser((e) => {
                    try {
                        forEachMessage(JSON.parse(e.data), (m) => onResponseMessage(m, session));
                    } catch {
                        // Non-JSON event data is forwarded but not logged.
                    }
                });
                upRes.setEncoding("utf8");
                upRes.on("data", (chunk: string) => {
                    res.write(chunk);
                    parser.push(chunk);
                });
                upRes.on("end", () => {
                    parser.end();
                    res.end();
                });
            } else {
                const chunks: Buffer[] = [];
                upRes.on("data", (chunk: Buffer) => chunks.push(chunk));
                upRes.on("end", () => {
                    let data = Buffer.concat(chunks);
                    if (contentType.includes("json") && data.length > 0) {
                        try {
                            let message = JSON.parse(data.toString("utf8"));
                            if (listsTools) {
                                message = Array.isArray(message) ? message.map(filterToolList) : filterToolList(message);
                                data = Buffer.from(JSON.stringify(message));
                            }
                            forEachMessage(message, (m) => onResponseMessage(m, session));
                        } catch {
                            // Forwarded unchanged.
                        }
                    }
                    res.end(data);
                });
            }
            upRes.on("error", () => res.destroy());
        });
        upstreamReq.on("error", (e) => {
            log.httpErrors.push(`${new Date().toISOString()} ${req.method} ${target.pathname}: ${e.message}`);
            if (!res.headersSent) {
                res.writeHead(502, { "content-type": "application/json" });
            }
            res.end(JSON.stringify({ error: `mods-eval proxy: upstream unreachable (${e.message})` }));
        });
        res.on("close", () => upstreamReq.destroy());
        upstreamReq.end(body);
    }

    const server = http.createServer((req, res) => {
        handle(req, res).catch((e: Error) => {
            log.httpErrors.push(`${new Date().toISOString()} proxy error: ${e.message}`);
            if (!res.headersSent) {
                res.writeHead(500);
            }
            res.end();
        });
    });

    await new Promise<void>((resolve, reject) => {
        server.once("error", (e: NodeJS.ErrnoException) =>
            reject(
                new Error(
                    e.code === "EADDRINUSE"
                        ? `MCP proxy port ${opts.port} is in use; stop the other process or choose --proxy-port`
                        : `MCP proxy failed to start: ${e.message}`
                )
            )
        );
        server.listen(opts.port, host, resolve);
    });

    const port = (server.address() as { port: number }).port;
    let stopped: Promise<TrajectoryLog> | null = null;

    return {
        url: `http://${host}:${port}${upstream.pathname}${upstream.search}`,
        log: () => log,
        stop() {
            stopped ??= (async () => {
                server.closeAllConnections();
                await new Promise<void>((resolve) => server.close(() => resolve()));
                log.stoppedAt = new Date().toISOString();
                if (opts.logPath) {
                    await writeFile(opts.logPath, JSON.stringify(log, null, 2));
                }
                return log;
            })();
            return stopped;
        }
    };
}

function readBody(req: IncomingMessage): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
    });
}

function headerValue(headers: IncomingHttpHeaders, name: string): string | null {
    const v = headers[name];
    return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

function isObject(x: unknown): x is Record<string, unknown> {
    return typeof x === "object" && x !== null && !Array.isArray(x);
}
