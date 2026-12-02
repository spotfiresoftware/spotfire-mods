/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { SseParser } from "./sse.js";

export class McpError extends Error {
    constructor(
        message: string,
        readonly code: number | null = null
    ) {
        super(message);
    }
}

export interface McpClientOptions {
    token?: string;
    clientName?: string;
    timeoutMs?: number;
}

const PROTOCOL_VERSION = "2025-06-18";

/** A minimal MCP Streamable HTTP client: initialize, list and call tools. */
export class McpClient {
    private sessionId: string | null = null;
    private protocolVersion: string | null = null;
    private nextId = 1;

    constructor(
        private readonly url: string,
        private readonly opts: McpClientOptions = {}
    ) {}

    async initialize(): Promise<unknown> {
        const result = await this.request("initialize", {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: {},
            clientInfo: { name: this.opts.clientName ?? "mods-eval", version: "0.1.0" }
        });
        const r = result as { protocolVersion?: unknown };
        this.protocolVersion = typeof r?.protocolVersion === "string" ? r.protocolVersion : PROTOCOL_VERSION;
        await this.notify("notifications/initialized");
        return result;
    }

    async listTools(): Promise<{ name: string; inputSchema?: unknown; description?: string }[]> {
        const tools: { name: string; inputSchema?: unknown; description?: string }[] = [];
        let cursor: string | undefined;
        do {
            const result = (await this.request("tools/list", cursor ? { cursor } : {})) as {
                tools?: { name: string }[];
                nextCursor?: string;
            };
            tools.push(...(result.tools ?? []));
            cursor = result.nextCursor;
        } while (cursor);
        return tools;
    }

    /**
     * The tools, once `ready` holds for them (by default: there are some), or the last list after `timeoutMs`. The
     * dev server's attach client answers initialize itself and lists no tools until it has attached to the relay, and
     * the relay lists Spotfire's tools once Spotfire is paired.
     */
    async waitForTools(
        ready: (tools: { name: string }[]) => boolean = (t) => t.length > 0,
        timeoutMs = 30_000
    ): Promise<{ name: string; inputSchema?: unknown; description?: string }[]> {
        const end = Date.now() + timeoutMs;
        for (;;) {
            const tools = await this.listTools();
            if (ready(tools) || Date.now() >= end) {
                return tools;
            }
            await new Promise((r) => setTimeout(r, 500));
        }
    }

    callTool(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
        return this.request("tools/call", { name, arguments: args });
    }

    async close(): Promise<void> {
        if (!this.sessionId) {
            return;
        }
        try {
            await fetch(this.url, { method: "DELETE", headers: this.headers(), signal: this.signal() });
        } catch {
            // Session cleanup is best effort.
        }
        this.sessionId = null;
    }

    private async notify(method: string, params?: unknown): Promise<void> {
        const res = await this.post({ jsonrpc: "2.0", method, ...(params ? { params } : {}) });
        await res.body?.cancel();
    }

    private async request(method: string, params: unknown): Promise<unknown> {
        const id = this.nextId++;
        const res = await this.post({ jsonrpc: "2.0", id, method, params });
        const contentType = res.headers.get("content-type") ?? "";
        const message = contentType.includes("text/event-stream")
            ? await readSseResponse(res, id)
            : findResponse(JSON.parse(await res.text()), id);
        if (!message) {
            throw new McpError(`no response to ${method} (id ${id})`);
        }
        if (message.error) {
            throw new McpError(`${method} failed: ${message.error.message}`, message.error.code ?? null);
        }
        return message.result;
    }

    private async post(message: unknown): Promise<Response> {
        let res: Response;
        try {
            res = await fetch(this.url, {
                method: "POST",
                headers: { ...this.headers(), "content-type": "application/json" },
                body: JSON.stringify(message),
                signal: this.signal()
            });
        } catch (e) {
            throw new McpError(`cannot reach ${this.url}: ${(e as Error).message}`);
        }
        const session = res.headers.get("mcp-session-id");
        if (session) {
            this.sessionId = session;
        }
        if (!res.ok) {
            const text = await res.text().catch(() => "");
            throw new McpError(`HTTP ${res.status} from ${this.url}${text ? `: ${text.slice(0, 500)}` : ""}`);
        }
        return res;
    }

    private headers(): Record<string, string> {
        const h: Record<string, string> = { accept: "application/json, text/event-stream" };
        if (this.sessionId) {
            h["mcp-session-id"] = this.sessionId;
        }
        if (this.protocolVersion) {
            h["mcp-protocol-version"] = this.protocolVersion;
        }
        if (this.opts.token) {
            h["authorization"] = `Bearer ${this.opts.token}`;
        }
        return h;
    }

    private signal(): AbortSignal {
        return AbortSignal.timeout(this.opts.timeoutMs ?? 120_000);
    }
}

interface RpcResponse {
    id?: unknown;
    result?: unknown;
    error?: { code?: number; message: string };
}

function findResponse(body: unknown, id: number): RpcResponse | null {
    const messages = Array.isArray(body) ? body : [body];
    return (messages.find((m) => typeof m === "object" && m !== null && (m as RpcResponse).id === id) ??
        null) as RpcResponse | null;
}

async function readSseResponse(res: Response, id: number): Promise<RpcResponse | null> {
    let found: RpcResponse | null = null;
    const parser = new SseParser((e) => {
        try {
            found ??= findResponse(JSON.parse(e.data), id);
        } catch {
            // Ignore non-JSON events.
        }
    });
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    while (!found) {
        const { value, done } = await reader.read();
        if (done) {
            parser.end();
            break;
        }
        parser.push(value);
    }
    await reader.cancel().catch(() => {});
    return found;
}
