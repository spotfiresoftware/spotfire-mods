/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { mkdtemp } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";

export function tempDir(prefix = "mods-eval-test-"): Promise<string> {
    return mkdtemp(path.join(os.tmpdir(), prefix));
}

export interface FakeMcpServer {
    url: string;
    authHeaders: (string | undefined)[];
    close(): Promise<void>;
}

const TOOLS = [
    { name: "run_verification", description: "Runs a script", inputSchema: { type: "object" } },
    { name: "describe_analysis", description: "Describes the analysis", inputSchema: { type: "object" } }
];

/** A Streamable HTTP MCP server that answers with JSON bodies or with an SSE stream. */
export async function startFakeMcpServer(mode: "json" | "sse"): Promise<FakeMcpServer> {
    const authHeaders: (string | undefined)[] = [];
    let sessions = 0;

    const respond = (msg: Record<string, unknown>): { result: unknown } | { error: unknown } => {
        switch (msg.method) {
            case "initialize":
                return {
                    result: {
                        protocolVersion: "2025-06-18",
                        capabilities: { tools: {} },
                        serverInfo: { name: "fake-spotfire", version: "1" }
                    }
                };
            case "tools/list":
                return { result: { tools: TOOLS } };
            case "tools/call": {
                const params = msg.params as { name: string; arguments?: Record<string, unknown> };
                if (!TOOLS.some((t) => t.name === params.name)) {
                    return { error: { code: -32602, message: `unknown tool ${params.name}` } };
                }
                return {
                    result: {
                        content: [{ type: "text", text: JSON.stringify({ tool: params.name, args: params.arguments }) }],
                        isError: params.arguments?.fail === true
                    }
                };
            }
            default:
                return { error: { code: -32601, message: "method not found" } };
        }
    };

    const server = http.createServer((req, res) => {
        authHeaders.push(req.headers.authorization);
        if (req.method === "DELETE") {
            res.writeHead(200).end();
            return;
        }
        if (req.method !== "POST") {
            res.writeHead(405).end();
            return;
        }
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
            const parsed = JSON.parse(body);
            const messages = (Array.isArray(parsed) ? parsed : [parsed]) as Record<string, unknown>[];
            const replies = messages
                .filter((m) => m.id !== undefined)
                .map((m) => ({ jsonrpc: "2.0", id: m.id, ...respond(m) }));
            const headers: Record<string, string> = {};
            if (messages.some((m) => m.method === "initialize")) {
                headers["mcp-session-id"] = `session-${++sessions}`;
            }
            if (replies.length === 0) {
                res.writeHead(202, headers).end();
                return;
            }
            if (mode === "json") {
                res.writeHead(200, { ...headers, "content-type": "application/json" });
                res.end(JSON.stringify(replies.length === 1 ? replies[0] : replies));
                return;
            }
            res.writeHead(200, { ...headers, "content-type": "text/event-stream" });
            for (const reply of replies) {
                const event = `event: message\ndata: ${JSON.stringify(reply)}\n\n`;
                // Split the event across writes to exercise incremental parsing.
                const mid = Math.floor(event.length / 2);
                res.write(": keep-alive\n\n");
                res.write(event.slice(0, mid));
                res.write(event.slice(mid));
            }
            res.end();
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    return {
        url: `http://127.0.0.1:${port}/mcp`,
        authHeaders,
        close: () =>
            new Promise((resolve) => {
                server.closeAllConnections();
                server.close(() => resolve());
            })
    };
}
