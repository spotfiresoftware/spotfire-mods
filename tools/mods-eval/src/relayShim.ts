/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// The project's `spotfire` MCP server as the agent's client starts it, with the harness in between: a stdio MCP server
// that forwards each message to the harness's logging proxy (`--proxy`), whose upstream bridge starts the command of
// the workspace's `.mcp.json` (the relay's `mcp.js --attach`) for this session. It behaves as that command would: when
// it cannot attach (no relay running), initialize fails and the shim exits; the relay's notifications, such as
// tools/list_changed once Spotfire pairs, come back from the bridge (`--notifications`).
//   node relayShim.js --proxy <url> --notifications <url>
import { parseArgs } from "node:util";

type JsonRpc = { jsonrpc?: string; id?: string | number | null; method?: string; result?: unknown; error?: unknown };

const { values } = parseArgs({ options: { proxy: { type: "string" }, notifications: { type: "string" } } });
if (!values.proxy || !values.notifications) {
    process.stderr.write("usage: relayShim --proxy <url> --notifications <url>\n");
    process.exit(2);
}
const proxyUrl = values.proxy;
const notificationsUrl = values.notifications;
let sessionId: string | null = null;
let initialized: Promise<boolean> | null = null;
let closing = false;
// Calling process.exit with a fetch still open crashes node on Windows (0xC0000409): abort it, end stdin, and let
// the process end by itself.
const polling = new AbortController();

function finish(code: number): void {
    closing = true;
    process.exitCode = code;
    polling.abort();
    process.stdin.destroy();
}

const write = (message: unknown) => process.stdout.write(JSON.stringify(message) + "\n");

async function post(message: JsonRpc): Promise<JsonRpc[]> {
    const res = await fetch(proxyUrl, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            ...(sessionId ? { "mcp-session-id": sessionId } : {})
        },
        body: JSON.stringify(message)
    });
    sessionId = res.headers.get("mcp-session-id") ?? sessionId;
    const text = await res.text();
    if (!text.trim()) {
        return [];
    }
    if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) {
        return text
            .split(/\r?\n/)
            .filter((l) => l.startsWith("data:"))
            .flatMap((l) => {
                const data = JSON.parse(l.slice(5)) as JsonRpc | JsonRpc[];
                return Array.isArray(data) ? data : [data];
            });
    }
    const data = JSON.parse(text) as JsonRpc | JsonRpc[] | { error?: string };
    if (!res.ok && !Array.isArray(data) && !("jsonrpc" in data)) {
        throw new Error(String((data as { error?: string }).error ?? `HTTP ${res.status}`));
    }
    return Array.isArray(data) ? data : [data as JsonRpc];
}

async function forward(message: JsonRpc): Promise<JsonRpc[]> {
    try {
        return await post(message);
    } catch (e) {
        return message.id === undefined || message.id === null
            ? []
            : [{ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: (e as Error).message } }];
    }
}

async function relayNotifications(): Promise<void> {
    while (!closing && sessionId) {
        let res: Response;
        let notifications: JsonRpc[];
        try {
            res = await fetch(notificationsUrl, { headers: { "mcp-session-id": sessionId }, signal: polling.signal });
            notifications = (await res.json().catch(() => [])) as JsonRpc[];
        } catch {
            return;
        }
        notifications.forEach(write);
        if (res.status === 404 || res.status === 410) {
            // The attach adapter ended: so does the server the client started.
            process.stderr.write("The development server's MCP connection closed.\n");
            finish(1);
        }
    }
}

async function handle(message: JsonRpc): Promise<void> {
    if (message.method === "initialize") {
        initialized = forward(message).then((replies) => {
            replies.forEach(write);
            const failed = replies.some((r) => r.id === message.id && r.error !== undefined);
            if (failed) {
                const why = replies.find((r) => r.error) as { error?: { message?: string } } | undefined;
                process.stderr.write(`${why?.error?.message ?? "Could not attach to the development server."}\n`);
                // As the attach adapter does when there is no relay to attach to.
                finish(1);
                return false;
            }
            void relayNotifications();
            return true;
        });
        await initialized;
        return;
    }
    if (!initialized || !(await initialized)) {
        return;
    }
    (await forward(message)).forEach(write);
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
    buffer += chunk;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) {
            continue;
        }
        try {
            void handle(JSON.parse(line) as JsonRpc);
        } catch {
            // Not JSON-RPC.
        }
    }
});
process.stdin.on("end", () => {
    if (closing) {
        return;
    }
    const id = sessionId;
    finish(0);
    if (id) {
        void fetch(proxyUrl, { method: "DELETE", headers: { "mcp-session-id": id } }).catch(() => {});
    }
});
