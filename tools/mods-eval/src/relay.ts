/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// A run's MCP relay: the project's development server (`npm run dev`, @spotfire/mods-dev-server 1.5) relays Spotfire's
// document tools from the paired analysis. The harness pairs it with Spotfire through spotfire-cli (`pair-relay`), and
// reaches it, as the agent's MCP client would, through the
// relay's attach adapter (`mcp.js --attach`) behind a small Streamable HTTP bridge, so the proxy, its log and the
// grading talk to it as to any MCP server.
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFile, readdir, readFile } from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { exists } from "./fsUtil.js";

/** Where a relay writes the attach adapter's port and token, under the home folder of the user who runs it. */
export const RELAY_STATE_DIR = ".spotfire-mods-relay";

/**
 * A pairing URL `http://127.0.0.1:<port>/#<key>` (`#key=<key>` before 3 Dec): in the relay's start line `Connect Spotfire
 * to …`, or on its own in the agent's message.
 */
const PAIRING_LINE = /(http:\/\/127\.0\.0\.1:(\d+)\/#(?:key=)?[0-9a-f]+(?:-[0-9a-f]+)*)/g;

export interface PairingUrl {
    /** The private connection URL, with its single-use key; never shown to the agent. */
    connectionUrl: string;
    /** The relay's mod server, without the key: what connect_mod takes. */
    serverUrl: string;
    port: number;
}

/** The latest pairing URL in a relay's output, or null. */
export function findPairingUrl(text: string): PairingUrl | null {
    let last: RegExpExecArray | null = null;
    for (const m of text.matchAll(PAIRING_LINE)) {
        last = m;
    }
    if (!last) {
        return null;
    }
    const port = Number(last[2]);
    return { connectionUrl: last[1]!, serverUrl: `http://127.0.0.1:${port}/`, port };
}

/** Waits until one of `files` (the dev server's output) has the pairing URL; null when `timeoutMs` passes or it exits. */
export async function waitForPairingUrl(
    files: string[],
    timeoutMs: number,
    stillRunning: () => boolean
): Promise<PairingUrl | null> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        for (const file of files) {
            if (await exists(file)) {
                const found = findPairingUrl(await readFile(file, "utf8"));
                if (found) {
                    return found;
                }
            }
        }
        if (Date.now() > deadline || !stillRunning()) {
            return null;
        }
        await new Promise((r) => setTimeout(r, 250));
    }
}

/** The relays whose state files are under `homeDir`, as their process ids and attach ports. */
export async function relayStates(homeDir: string): Promise<{ pid: number; port: number; file: string }[]> {
    const dir = path.join(homeDir, RELAY_STATE_DIR);
    if (!(await exists(dir))) {
        return [];
    }
    const out: { pid: number; port: number; file: string }[] = [];
    for (const name of await readdir(dir)) {
        if (!name.endsWith(".json")) {
            continue;
        }
        try {
            const state = JSON.parse(await readFile(path.join(dir, name), "utf8")) as { pid?: unknown; port?: unknown };
            if (typeof state.pid === "number" && typeof state.port === "number" && alive(state.pid)) {
                out.push({ pid: state.pid, port: state.port, file: name });
            }
        } catch {
            // Being written or removed.
        }
    }
    return out;
}

/** Whether a process runs, as the attach adapter tells a live relay from a state file a killed one left behind. */
function alive(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (e) {
        return (e as NodeJS.ErrnoException).code === "EPERM";
    }
}

/**
 * Waits, up to `timeoutMs`, until none of `pids` runs, as the attach adapter must not see a relay being stopped next to
 * the next one. Resolves with the process ids of the relays that run then.
 */
export async function waitForRelaysGone(homeDir: string, pids: number[], timeoutMs = 15_000): Promise<number[]> {
    const until = Date.now() + timeoutMs;
    while (pids.some(alive) && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 250));
    }
    return (await relayStates(homeDir)).map((s) => s.pid);
}

export interface RelayBridge {
    /** A Streamable HTTP MCP endpoint whose sessions are attach adapters of the workspace's relay. */
    url: string;
    /** GET with an `mcp-session-id` header: the relay's notifications for that session (waits up to 20 s for one). */
    notificationsUrl: string;
    stop(): Promise<void>;
}

export interface AttachCommand {
    command: string;
    args: string[];
    env?: Record<string, string>;
}

export interface RelayBridgeOptions {
    workspaceDir: string;
    env: NodeJS.ProcessEnv;
    /** The attach adapter's diagnostics (its stderr) are appended here. */
    logFile?: string;
    /**
     * The command that starts an attach adapter, or a function that reads it when a session opens (e.g. from the
     * workspace's `.mcp.json`, as an MCP client does when it starts or reconnects the server); the relay's
     * `mcp.js --attach` in the workspace by default.
     */
    attachCommand?: AttachCommand | (() => Promise<AttachCommand | null>);
    /** How long a request may take; the relay's own timeout should be shorter. */
    requestTimeoutMs?: number;
    /** Called once per session with whether its attach adapter answered initialize, and why not. */
    onAttach?: (ok: boolean, why: string | null) => void;
}

/**
 * The project's own `spotfire` server from `.mcp.json` (`mcpServers.spotfire`, a stdio command), as an MCP client would
 * start it; null when there is none. `node` is this node, since the sealed environment may not find another.
 */
export async function projectMcpServer(workspaceDir: string, name = "spotfire"): Promise<AttachCommand | null> {
    const file = path.join(workspaceDir, ".mcp.json");
    if (!(await exists(file))) {
        return null;
    }
    try {
        const config = JSON.parse(await readFile(file, "utf8")) as {
            mcpServers?: Record<string, { type?: string; command?: string; args?: unknown; env?: Record<string, string> }>;
        };
        const server = config.mcpServers?.[name];
        if (!server || typeof server.command !== "string" || (server.type !== undefined && server.type !== "stdio")) {
            return null;
        }
        const args = Array.isArray(server.args) ? server.args.map(String) : [];
        return {
            command: server.command === "node" ? process.execPath : server.command,
            args,
            ...(server.env ? { env: server.env } : {})
        };
    } catch {
        return null;
    }
}

/** The output files of the agent's background shell commands, from a Claude Code tool result's text. */
export function backgroundOutputFiles(text: string): string[] {
    return [...text.matchAll(/Output is being written to: (\S+?\.output)\b/g)].map((m) => m[1]!);
}

interface Session {
    child: ChildProcess;
    pending: Map<string, (message: unknown) => void>;
    stderr: string;
    exited: boolean;
    notifications: JsonRpc[];
    waiters: (() => void)[];
}

type JsonRpc = { jsonrpc?: string; id?: string | number | null; method?: string; result?: unknown; error?: unknown };

const idKey = (id: string | number) => `${typeof id}:${id}`;

/**
 * Starts a Streamable HTTP endpoint on loopback for the workspace's relay. Each MCP session (each initialize) gets an
 * attach adapter of its own, as each of a user's MCP clients would: requests go to its stdin and their responses come
 * back as JSON. The relay's notifications (e.g. tools/list_changed once Spotfire pairs) are kept per session for
 * `notificationsUrl`.
 */
export async function startRelayBridge(opts: RelayBridgeOptions): Promise<RelayBridge> {
    const sessions = new Map<string, Session>();
    const timeoutMs = opts.requestTimeoutMs ?? 11 * 60_000;
    const defaultAttach: AttachCommand = {
        command: process.execPath,
        args: [
            path.join(opts.workspaceDir, "node_modules", "@spotfire", "mods-dev-server", "mcp.js"),
            "--attach",
            "--root",
            opts.workspaceDir
        ]
    };
    const log = (text: string) => (opts.logFile ? appendFile(opts.logFile, text).catch(() => {}) : Promise.resolve());

    async function open(): Promise<[string, Session]> {
        const attach =
            (typeof opts.attachCommand === "function" ? await opts.attachCommand() : opts.attachCommand) ?? defaultAttach;
        const child = spawn(attach.command, attach.args, {
            cwd: opts.workspaceDir,
            env: { ...opts.env, ...(attach.env ?? {}) },
            stdio: ["pipe", "pipe", "pipe"],
            windowsHide: true
        });
        const session: Session = { child, pending: new Map(), stderr: "", exited: false, notifications: [], waiters: [] };
        let buffer = "";
        child.stdout!.setEncoding("utf8");
        child.stdout!.on("data", (chunk: string) => {
            buffer += chunk;
            let nl: number;
            while ((nl = buffer.indexOf("\n")) >= 0) {
                const line = buffer.slice(0, nl).trim();
                buffer = buffer.slice(nl + 1);
                if (!line) {
                    continue;
                }
                let message: JsonRpc;
                try {
                    message = JSON.parse(line);
                } catch {
                    continue;
                }
                const isResponse = message.method === undefined && (message.id !== undefined && message.id !== null);
                if (isResponse) {
                    const resolve = session.pending.get(idKey(message.id!));
                    session.pending.delete(idKey(message.id!));
                    resolve?.(message);
                } else if (message.method !== undefined && (message.id === undefined || message.id === null)) {
                    session.notifications.push(message);
                    session.waiters.splice(0).forEach((wake) => wake());
                }
            }
        });
        child.stderr!.setEncoding("utf8");
        child.stderr!.on("data", (chunk: string) => {
            session.stderr = (session.stderr + chunk).slice(-4000);
            void log(chunk);
        });
        const fail = (why: string) => {
            session.exited = true;
            for (const [key, resolve] of session.pending) {
                const id = key.startsWith("number:") ? Number(key.slice(7)) : key.slice(7);
                resolve({ jsonrpc: "2.0", id, error: { code: -32000, message: why } });
            }
            session.pending.clear();
            session.waiters.splice(0).forEach((wake) => wake());
        };
        child.stdin!.on("error", () => {});
        child.on("error", (e) => fail(`the relay's attach adapter did not start: ${e.message}`));
        child.on("exit", (code) =>
            fail(`the relay's attach adapter exited (${code}): ${session.stderr.trim().split(/\r?\n/).slice(-3).join(" ")}`)
        );
        const id = randomUUID();
        sessions.set(id, session);
        return [id, session];
    }

    function send(session: Session, message: JsonRpc): Promise<unknown> | null {
        if (session.exited) {
            return message.id === undefined || message.id === null
                ? null
                : Promise.resolve({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: "the relay's attach adapter has exited" } });
        }
        session.child.stdin!.write(JSON.stringify(message) + "\n");
        if (message.method === undefined || message.id === undefined || message.id === null) {
            return null;
        }
        const key = idKey(message.id);
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                session.pending.delete(key);
                resolve({ jsonrpc: "2.0", id: message.id, error: { code: -32001, message: "mods-eval relay bridge: request timed out" } });
            }, timeoutMs);
            session.pending.set(key, (m) => {
                clearTimeout(timer);
                resolve(m);
            });
        });
    }

    function close(id: string): void {
        const session = sessions.get(id);
        sessions.delete(id);
        if (session && !session.exited) {
            // Ending stdin lets the adapter close its connection to the relay; kill it if it lingers.
            session.child.stdin?.end();
            setTimeout(() => {
                if (!session.exited) {
                    session.child.kill();
                }
            }, 1000).unref();
        }
    }

    async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const header = req.headers["mcp-session-id"];
        const sessionId = Array.isArray(header) ? header[0] : header;
        if (req.method === "DELETE") {
            if (sessionId) {
                close(sessionId);
            }
            res.writeHead(200).end();
            return;
        }
        if (req.method === "GET" && (req.url ?? "").endsWith("/notifications")) {
            const session = sessionId ? sessions.get(sessionId) : undefined;
            if (!session) {
                res.writeHead(404, { "content-type": "application/json" }).end("[]");
                return;
            }
            if (session.notifications.length === 0 && !session.exited) {
                await new Promise<void>((resolve) => {
                    const timer = setTimeout(resolve, 20_000);
                    session.waiters.push(() => {
                        clearTimeout(timer);
                        resolve();
                    });
                });
            }
            res.writeHead(session.exited && session.notifications.length === 0 ? 410 : 200, {
                "content-type": "application/json"
            });
            res.end(JSON.stringify(session.notifications.splice(0)));
            return;
        }
        if (req.method !== "POST") {
            res.writeHead(405, { allow: "POST, DELETE" }).end();
            return;
        }
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
            chunks.push(chunk as Buffer);
        }
        let body: unknown;
        try {
            body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
            res.writeHead(400, { "content-type": "application/json" });
            res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
            return;
        }
        const messages = (Array.isArray(body) ? body : [body]) as JsonRpc[];
        let id = sessionId;
        let session = id ? sessions.get(id) : undefined;
        const opened = !session;
        if (!session) {
            if (!messages.some((m) => m.method === "initialize")) {
                res.writeHead(sessionId ? 404 : 400, { "content-type": "application/json" });
                res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "No such MCP session" } }));
                return;
            }
            [id, session] = await open();
        }
        const replies = (await Promise.all(messages.map((m) => send(session!, m)))).filter((r) => r !== null);
        if (opened && opts.onAttach) {
            const init = messages.find((m) => m.method === "initialize");
            const reply = (replies as JsonRpc[]).find((r) => r.id === init?.id);
            const error = reply?.error as { message?: string } | undefined;
            opts.onAttach(reply !== undefined && error === undefined, reply === undefined ? "no answer to initialize" : (error?.message ?? null));
        }
        const headers = { "mcp-session-id": id! };
        if (replies.length === 0) {
            res.writeHead(202, headers).end();
            return;
        }
        res.writeHead(200, { ...headers, "content-type": "application/json" });
        res.end(JSON.stringify(Array.isArray(body) ? replies : replies[0]));
    }

    const server = http.createServer((req, res) => {
        handle(req, res).catch((e: Error) => {
            if (!res.headersSent) {
                res.writeHead(500, { "content-type": "application/json" });
            }
            res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32603, message: e.message } }));
        });
    });
    // Requests wait as long as the relay's tools take.
    server.requestTimeout = 0;
    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    const { port } = server.address() as { port: number };
    return {
        url: `http://127.0.0.1:${port}/mcp`,
        notificationsUrl: `http://127.0.0.1:${port}/mcp/notifications`,
        async stop() {
            for (const id of [...sessions.keys()]) {
                close(id);
            }
            server.closeAllConnections();
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    };
}
