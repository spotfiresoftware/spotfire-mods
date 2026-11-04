/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { randomUUID } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { matchValue } from "./evaluator.js";
import { sha256 } from "./fsUtil.js";
import { parseMatchers, readStructured, Validator } from "./parser.js";
import type { ValueMatcher } from "./types.js";

export interface MockRule {
    when: ValueMatcher[];
    /** A complete MCP tool result, e.g. `{ content: [{ type: text, text: ... }], isError: false }`. */
    result: unknown;
}

export interface MockTool {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    /** Built-in behavior; rules still decide the result when the built-in check passes. */
    handler: "run-verification" | null;
    rules: MockRule[];
}

export interface MockTable {
    name: string;
    columns: { name: string; dataType: string }[];
}

export interface MockSpotfireSpec {
    serverName: string;
    serverVersion: string;
    instructions: string | null;
    devServerUrl: string;
    analysis: { tables: MockTable[] };
    tools: MockTool[];
    sourcePath: string;
    sourceSha256: string;
}

export interface MockSpotfire {
    url: string;
    stop(): Promise<void>;
}

const PROTOCOL_VERSION = "2025-06-18";

export async function loadMockSpec(file: string): Promise<MockSpotfireSpec> {
    const abs = path.resolve(file);
    const { data, text } = await readStructured(abs);
    const v = new Validator(abs);
    const o = v.object("", data);
    const analysis = v.object("analysis", o?.analysis, true);
    const spec: MockSpotfireSpec = {
        serverName: v.string("serverName", o?.serverName, true) ?? "spotfire-mock",
        serverVersion: v.string("serverVersion", o?.serverVersion, true) ?? "mock",
        instructions: v.string("instructions", o?.instructions, true) ?? null,
        devServerUrl: v.url("devServerUrl", o?.devServerUrl, true) ?? "http://127.0.0.1:8090",
        analysis: {
            tables: (v.array("analysis.tables", analysis?.tables, true) ?? []).map((t, i) => {
                const to = v.object(`analysis.tables[${i}]`, t);
                return {
                    name: v.string(`analysis.tables[${i}].name`, to?.name) ?? "",
                    columns: (v.array(`analysis.tables[${i}].columns`, to?.columns, true) ?? []).map((c, j) => {
                        const co = v.object(`analysis.tables[${i}].columns[${j}]`, c);
                        return {
                            name: v.string(`analysis.tables[${i}].columns[${j}].name`, co?.name) ?? "",
                            dataType: v.string(`analysis.tables[${i}].columns[${j}].dataType`, co?.dataType) ?? ""
                        };
                    })
                };
            })
        },
        tools: [],
        sourcePath: abs,
        sourceSha256: sha256(text)
    };
    for (const [i, raw] of (v.array("tools", o?.tools) ?? []).entries()) {
        const at = `tools[${i}]`;
        const t = v.object(at, raw);
        const handler = t?.handler === undefined ? null : v.oneOf(`${at}.handler`, t.handler, ["run-verification"] as const);
        const rules = (v.array(`${at}.rules`, t?.rules, true) ?? []).map((r, j) => {
            const ro = v.object(`${at}.rules[${j}]`, r);
            if (ro && ro.result === undefined) {
                v.error(`${at}.rules[${j}].result`, "is required");
            }
            return { when: parseMatchers(v, `${at}.rules[${j}].when`, ro?.when), result: ro?.result };
        });
        if (!handler && rules.length === 0) {
            v.error(at, "needs a handler or at least one rule");
        }
        spec.tools.push({
            name: v.string(`${at}.name`, t?.name) ?? "",
            description: v.string(`${at}.description`, t?.description) ?? "",
            inputSchema: v.object(`${at}.inputSchema`, t?.inputSchema, true) ?? { type: "object" },
            handler: handler ?? null,
            rules
        });
    }
    const names = spec.tools.map((t) => t.name);
    if (new Set(names).size !== names.length) {
        v.error("tools", "tool names must be unique");
    }
    v.throwIfErrors();
    return spec;
}

/** A stand-in for the Spotfire MCP server: Streamable HTTP with JSON responses, tools defined by a spec file. */
export async function startMockSpotfire(
    spec: MockSpotfireSpec,
    opts: { port: number; host?: string; path?: string }
): Promise<MockSpotfire> {
    const host = opts.host ?? "127.0.0.1";
    const mcpPath = opts.path ?? "/mcp";
    const sessions = new Set<string>();

    async function handleMessage(msg: Record<string, unknown>): Promise<Record<string, unknown> | null> {
        const id = msg.id;
        const reply = (body: { result: unknown } | { error: { code: number; message: string } }) =>
            id === undefined || id === null ? null : { jsonrpc: "2.0", id, ...body };
        const params = (msg.params ?? {}) as Record<string, unknown>;
        switch (msg.method) {
            case "initialize":
                return reply({
                    result: {
                        protocolVersion: typeof params.protocolVersion === "string" ? params.protocolVersion : PROTOCOL_VERSION,
                        capabilities: { tools: { listChanged: false } },
                        serverInfo: { name: spec.serverName, version: spec.serverVersion },
                        ...(spec.instructions ? { instructions: spec.instructions } : {})
                    }
                });
            case "ping":
                return reply({ result: {} });
            case "tools/list":
                return reply({
                    result: {
                        tools: spec.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }))
                    }
                });
            case "tools/call": {
                const tool = spec.tools.find((t) => t.name === params.name);
                if (!tool) {
                    return reply({ error: { code: -32602, message: `Unknown tool: ${String(params.name)}` } });
                }
                const args = (params.arguments ?? {}) as Record<string, unknown>;
                return reply({ result: await callTool(spec, tool, args) });
            }
            default:
                if (typeof msg.method === "string" && msg.method.startsWith("notifications/")) {
                    return null;
                }
                return reply({ error: { code: -32601, message: `Method not found: ${String(msg.method)}` } });
        }
    }

    const server = http.createServer((req, res) => {
        const url = new URL(req.url ?? "/", `http://${host}`);
        if (url.pathname !== mcpPath) {
            res.writeHead(404).end();
            return;
        }
        if (req.method === "DELETE") {
            sessions.delete(String(req.headers["mcp-session-id"]));
            res.writeHead(200).end();
            return;
        }
        if (req.method !== "POST") {
            // No server-initiated stream; the transport allows 405 here.
            res.writeHead(405, { allow: "POST, DELETE" }).end();
            return;
        }
        let body = "";
        req.setEncoding("utf8");
        req.on("data", (c: string) => (body += c));
        req.on("end", async () => {
            let parsed: unknown;
            try {
                parsed = JSON.parse(body);
            } catch {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
                return;
            }
            const messages = (Array.isArray(parsed) ? parsed : [parsed]) as Record<string, unknown>[];
            const headers: Record<string, string> = {};
            if (messages.some((m) => m.method === "initialize")) {
                const session = randomUUID();
                sessions.add(session);
                headers["mcp-session-id"] = session;
            }
            const replies = (await Promise.all(messages.map(handleMessage))).filter((r) => r !== null);
            if (replies.length === 0) {
                res.writeHead(202, headers).end();
                return;
            }
            res.writeHead(200, { ...headers, "content-type": "application/json" });
            res.end(JSON.stringify(Array.isArray(parsed) ? replies : replies[0]));
        });
    });

    await new Promise<void>((resolve, reject) => {
        server.once("error", (e: NodeJS.ErrnoException) =>
            reject(new Error(e.code === "EADDRINUSE" ? `mock Spotfire port ${opts.port} is in use` : e.message))
        );
        server.listen(opts.port, host, resolve);
    });
    const port = (server.address() as { port: number }).port;
    return {
        url: `http://${host}:${port}${mcpPath}`,
        stop: () =>
            new Promise((resolve) => {
                server.closeAllConnections();
                server.close(() => resolve());
            })
    };
}

async function callTool(spec: MockSpotfireSpec, tool: MockTool, args: Record<string, unknown>): Promise<unknown> {
    const schemaError = checkRequired(tool.inputSchema, args);
    if (schemaError) {
        return errorResult(schemaError);
    }
    if (tool.handler === "run-verification") {
        const problem = await checkScriptCanRun(spec, args);
        if (problem) {
            return errorResult(problem);
        }
    }
    const rule = tool.rules.find((r) => r.when.every((m) => matchValue(args, m).ok));
    if (rule) {
        return rule.result;
    }
    if (tool.handler === "run-verification") {
        return textResult({
            status: "ok",
            simulated: true,
            scriptId: args.scriptId,
            message:
                "Mock Spotfire: the mod loaded from the dev server and the script and its arguments are valid. " +
                "The script was not executed, so there is no result from the analysis."
        });
    }
    return errorResult(`The mock has no response for these arguments: ${JSON.stringify(args)}`);
}

function checkRequired(schema: Record<string, unknown>, args: Record<string, unknown>): string | null {
    const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
    const missing = required.filter((k) => args[k] === undefined);
    return missing.length > 0 ? `Missing required argument(s): ${missing.join(", ")}` : null;
}

interface ManifestParameter {
    name: string;
    type?: string;
    optional?: boolean;
}

/**
 * What Spotfire checks before it can run a script: the mod loads from the dev server, the manifest lists
 * the script, its built file is served, and the arguments match its parameters.
 */
async function checkScriptCanRun(spec: MockSpotfireSpec, args: Record<string, unknown>): Promise<string | null> {
    const scriptId = args.scriptId;
    const scriptArgs = (args.arguments ?? {}) as Record<string, unknown>;
    if (typeof scriptId !== "string") {
        return "scriptId must be a string.";
    }
    const base = spec.devServerUrl.replace(/\/+$/, "");
    let manifest: { scripts?: { id: string; file?: string; parameters?: ManifestParameter[] }[] };
    try {
        const res = await fetch(`${base}/mod-manifest.json`, { signal: AbortSignal.timeout(5000) });
        if (!res.ok) {
            return `Spotfire could not load mod-manifest.json from the dev server at ${base} (HTTP ${res.status}).`;
        }
        manifest = (await res.json()) as typeof manifest;
    } catch (e) {
        return `Spotfire could not reach the dev server at ${base} (${(e as Error).message}). Start it with npm run server.`;
    }
    const script = (manifest.scripts ?? []).find((s) => s.id === scriptId);
    if (!script) {
        return `The mod has no script "${scriptId}". Scripts: ${(manifest.scripts ?? []).map((s) => s.id).join(", ") || "none"}.`;
    }
    if (!script.file) {
        return `Script "${scriptId}" has no file in mod-manifest.json.`;
    }
    try {
        const res = await fetch(`${base}/${script.file.replace(/^\/+/, "")}`, { signal: AbortSignal.timeout(5000) });
        await res.body?.cancel();
        if (!res.ok) {
            return `The dev server does not serve ${script.file} (HTTP ${res.status}). Run npm run build.`;
        }
    } catch (e) {
        return `Spotfire could not load ${script.file} from the dev server (${(e as Error).message}).`;
    }
    const parameters = script.parameters ?? [];
    const missing = parameters.filter((p) => !p.optional && scriptArgs[p.name] === undefined).map((p) => p.name);
    if (missing.length > 0) {
        return `Missing argument(s) for script "${scriptId}": ${missing.join(", ")}.`;
    }
    const unknown = Object.keys(scriptArgs).filter((k) => !parameters.some((p) => p.name === k));
    if (unknown.length > 0) {
        return `Script "${scriptId}" has no parameter(s) ${unknown.join(", ")}.`;
    }
    const tableNames = spec.analysis.tables.map((t) => t.name);
    for (const p of parameters.filter((x) => x.type === "DataTable" && scriptArgs[x.name] !== undefined)) {
        if (tableNames.length > 0 && !tableNames.includes(String(scriptArgs[p.name]))) {
            return `The analysis has no data table "${String(scriptArgs[p.name])}". Data tables: ${tableNames.join(", ")}.`;
        }
    }
    return null;
}

function textResult(value: unknown): unknown {
    return { content: [{ type: "text", text: JSON.stringify(value) }], isError: false };
}

function errorResult(message: string): unknown {
    return { content: [{ type: "text", text: message }], isError: true };
}
