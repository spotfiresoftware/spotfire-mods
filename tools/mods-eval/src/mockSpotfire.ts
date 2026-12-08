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
import { mockTableRef } from "./spotfireLive.js";
import type { ValueMatcher } from "./types.js";

/**
 * How long a read from the mod's dev server may take. Real Spotfire allows connect_mod 2 minutes; a plain dev server
 * scanning a large project can take more than a few seconds to answer.
 */
const DEV_SERVER_READ_TIMEOUT_MS = 30_000;

export interface MockRule {
    when: ValueMatcher[];
    /** A complete MCP tool result, e.g. `{ content: [{ type: text, text: ... }], isError: false }`. */
    result: unknown;
}

/** Built-in behaviors, shaped like the live Spotfire tools of the same name. */
export const MOCK_HANDLERS = [
    "connect-mod",
    "run-verification",
    "mod-status",
    "search-document-entities",
    "describe-document-entity",
    "current-context",
    "read-skill"
] as const;

export type MockHandler = (typeof MOCK_HANDLERS)[number];

export interface MockTool {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    /** Built-in behavior; for run-verification, rules still decide the result when its checks pass. */
    handler: MockHandler | null;
    rules: MockRule[];
}

export interface MockTable {
    name: string;
    rowCount: number;
    columns: { name: string; dataType: string }[];
}

export interface MockSpotfireSpec {
    serverName: string;
    serverVersion: string;
    instructions: string | null;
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
        analysis: {
            tables: (v.array("analysis.tables", analysis?.tables, true) ?? []).map((t, i) => {
                const at = `analysis.tables[${i}]`;
                const to = v.object(at, t);
                return {
                    name: v.string(`${at}.name`, to?.name) ?? "",
                    rowCount: v.int(`${at}.rowCount`, to?.rowCount, { min: 0, optional: true }) ?? 0,
                    columns: (v.array(`${at}.columns`, to?.columns, true) ?? []).map((c, j) => {
                        const co = v.object(`${at}.columns[${j}]`, c);
                        return {
                            name: v.string(`${at}.columns[${j}].name`, co?.name) ?? "",
                            dataType: v.string(`${at}.columns[${j}].dataType`, co?.dataType) ?? ""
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
        const handler = t?.handler === undefined ? null : v.oneOf(`${at}.handler`, t.handler, MOCK_HANDLERS);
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

interface ManifestParameter {
    name: string;
    type?: string;
    optional?: boolean;
}

interface ManifestScript {
    id: string;
    name?: string;
    file?: string;
    visibility?: string;
    wrapInTransaction?: boolean;
    parameters?: ManifestParameter[];
}

interface ManifestSkill {
    id: string;
    name?: string;
    description?: string;
}

interface Manifest {
    id?: string;
    files?: string[];
    skills?: ManifestSkill[];
    name?: string;
    type?: string;
    version?: string;
    apiVersion?: string;
    scripts?: ManifestScript[];
    /** Scripts that run on a snapshot (TS-88048); internal unless they declare visibility public. */
    readOnlyScripts?: ManifestScript[];
}

/** The mod's scripts, then its read-only scripts, as Spotfire lists them. */
function scriptsOf(manifest: Manifest): (ManifestScript & { isReadOnly: boolean })[] {
    return [
        ...(manifest.scripts ?? []).map((s) => ({ ...s, isReadOnly: false })),
        ...(manifest.readOnlyScripts ?? []).map((s) => ({ ...s, isReadOnly: true }))
    ];
}

/** A mod loaded with connect_mod, as Spotfire keeps it in the analysis. */
interface ConnectedMod {
    serverUrl: string;
    manifestText: string;
    manifest: Manifest;
    connectedAt: string;
}

/** What the mock analysis holds across calls and sessions, like the analysis open in Spotfire. */
interface MockState {
    mods: Map<string, ConnectedMod>;
}

/** A stand-in for the Spotfire MCP server: Streamable HTTP with JSON responses, tools defined by a spec file. */
export async function startMockSpotfire(
    spec: MockSpotfireSpec,
    opts: { port: number; host?: string; path?: string }
): Promise<MockSpotfire> {
    const host = opts.host ?? "127.0.0.1";
    const mcpPath = opts.path ?? "/mcp";
    const sessions = new Set<string>();
    const state: MockState = { mods: new Map() };

    async function handleMessage(msg: Record<string, unknown>): Promise<Record<string, unknown> | null> {
        const id = msg.id;
        const reply = (body: { result: unknown } | { error: { code: number; message: string } }) =>
            id === undefined || id === null ? null : { jsonrpc: "2.0", id, ...body };
        const params = (msg.params ?? {}) as Record<string, unknown>;
        switch (msg.method) {
            case "initialize":
                return reply({
                    result: {
                        protocolVersion:
                            typeof params.protocolVersion === "string" ? params.protocolVersion : PROTOCOL_VERSION,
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
                        tools: spec.tools.map((t) => ({
                            name: t.name,
                            description: t.description,
                            inputSchema: t.inputSchema
                        }))
                    }
                });
            case "tools/call": {
                const tool = spec.tools.find((t) => t.name === params.name);
                if (!tool) {
                    return reply({ error: { code: -32602, message: `Unknown tool: ${String(params.name)}` } });
                }
                const args = (params.arguments ?? {}) as Record<string, unknown>;
                return reply({ result: await callTool(spec, state, tool, args) });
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

async function callTool(
    spec: MockSpotfireSpec,
    state: MockState,
    tool: MockTool,
    args: Record<string, unknown>
): Promise<unknown> {
    // Live Spotfire marks every argument of its other tools required, even those it lets you omit.
    const schemaError =
        tool.handler === null || tool.handler === "run-verification" ? checkRequired(tool.inputSchema, args) : null;
    if (schemaError) {
        return errorResult(schemaError);
    }
    switch (tool.handler) {
        case "connect-mod":
            return jsonResult(await connectMod(state, args));
        case "mod-status":
            return jsonResult({
                Mods: [...state.mods.entries()]
                    .filter(([id]) => !args.ModId || id === args.ModId)
                    .map(([, mod]) => describeMod(mod))
            });
        case "search-document-entities":
            return jsonResult(searchEntities(spec, args));
        case "describe-document-entity":
            return jsonResult(describeEntities(spec, args));
        case "current-context":
            return { content: [{ type: "text", text: currentContext(spec) }], isError: false };
        case "read-skill":
            return jsonResult(await readSkill(state, args));
        case "run-verification": {
            const refused = await checkVerification(spec, state, args);
            if (refused) {
                return jsonResult(refused);
            }
            break;
        }
    }
    const rule = tool.rules.find((r) => r.when.every((m) => matchValue(args, m).ok));
    if (rule) {
        return rule.result;
    }
    if (tool.handler === "run-verification") {
        const mod = state.mods.get(String(args.modId ?? ""));
        const scripts = mod ? scriptsOf(mod.manifest) : [];
        const readOnly = (scriptId: unknown) => scripts.find((s) => s.id === scriptId)?.isReadOnly === true;
        const run = (scriptId: unknown) => ({
            ScriptId: scriptId,
            ReadOnly: readOnly(scriptId) ? true : null,
            Result: null,
            ResultLeftOut: "Mock Spotfire does not execute scripts, so there is no result.",
            Error: null,
            FailureKind: null,
            Stack: null,
            SourceStack: null,
            Output:
                "Mock Spotfire: the mod, the script and its arguments are valid, but the script was not executed, " +
                "so this says nothing about what it does.",
            DurationMilliseconds: 0
        });
        return jsonResult({
            Passed: true,
            Script: run(args.scriptId),
            Assertion: args.assertionScriptId ? run(args.assertionScriptId) : null,
            ChangesUndone: true,
            // Live Spotfire runs on a snapshot when the script and any assertion are read-only.
            RanOnSnapshot: readOnly(args.scriptId) && (!args.assertionScriptId || readOnly(args.assertionScriptId)),
            ResultsUnavailable: null,
            RenderError: args.render ? "Mock Spotfire does not render." : null
        });
    }
    return errorResult(`The mock has no response for these arguments: ${JSON.stringify(args)}`);
}

function checkRequired(schema: Record<string, unknown>, args: Record<string, unknown>): string | null {
    const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
    const missing = required.filter((k) => args[k] === undefined);
    return missing.length > 0 ? `Missing required argument(s): ${missing.join(", ")}` : null;
}

const refusal = (error: string, detail: string) => ({ Error: error, Detail: detail });

async function fetchManifest(serverUrl: string): Promise<{ text: string; manifest: Manifest } | { problem: string }> {
    try {
        const res = await fetch(new URL("mod-manifest.json", serverUrl), { signal: AbortSignal.timeout(DEV_SERVER_READ_TIMEOUT_MS) });
        if (!res.ok) {
            return { problem: `The development server answered HTTP ${res.status} for mod-manifest.json.` };
        }
        const text = await res.text();
        return { text, manifest: JSON.parse(text) as Manifest };
    } catch (e) {
        return { problem: `Spotfire could not read the mod from ${serverUrl}: ${(e as Error).message}` };
    }
}

async function connectMod(state: MockState, args: Record<string, unknown>): Promise<unknown> {
    let url: URL | null = null;
    try {
        url = new URL(String(args.ServerUrl ?? ""));
    } catch {
        // Refused below.
    }
    if (!url || !/^https?:$/.test(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
        return refusal(
            "not_local",
            "The serverUrl must be the http(s) URL of a mods development server on this machine, such as http://127.0.0.1:8090/."
        );
    }
    const base = url.href.endsWith("/") ? url.href : `${url.href}/`;
    const fetched = await fetchManifest(base);
    if ("problem" in fetched) {
        return refusal("not_read", fetched.problem);
    }
    const { manifest, text } = fetched;
    if (!manifest.id) {
        return refusal("not_read", "The manifest is not valid: The required property 'id' is missing.");
    }
    // Spotfire's manifest check: a read-only script is listed under readOnlyScripts, never flagged under scripts, and
    // takes no transaction.
    for (const script of manifest.scripts ?? []) {
        if ("readOnly" in script) {
            return refusal("not_read", "The manifest is not valid: 'readOnly' is declared as a script property where it is not allowed.");
        }
    }
    for (const script of manifest.readOnlyScripts ?? []) {
        if ("wrapInTransaction" in script) {
            return refusal(
                "not_read",
                "The manifest is not valid: 'wrapInTransaction' is declared as a script property where it is not allowed."
            );
        }
    }
    for (const script of scriptsOf(manifest)) {
        if (!script.file) {
            return refusal("not_read", `The manifest is not valid: script '${script.id}' has no file.`);
        }
        try {
            const res = await fetch(new URL(script.file, base), { signal: AbortSignal.timeout(DEV_SERVER_READ_TIMEOUT_MS) });
            await res.body?.cancel();
            if (!res.ok) {
                return refusal(
                    "not_read",
                    `The development server does not serve ${script.file} (HTTP ${res.status}).`
                );
            }
        } catch (e) {
            return refusal("not_read", `Spotfire could not read ${script.file}: ${(e as Error).message}`);
        }
    }
    const mod: ConnectedMod = { serverUrl: base, manifestText: text, manifest, connectedAt: new Date().toISOString() };
    state.mods.set(manifest.id, mod);
    return describeMod(mod);
}

function describeMod(mod: ConnectedMod): unknown {
    return {
        Id: mod.manifest.id,
        Name: mod.manifest.name ?? mod.manifest.id,
        Type: mod.manifest.type === "action" ? "Action" : "Visualization",
        Version: mod.manifest.version ?? null,
        ApiVersion: mod.manifest.apiVersion ?? null,
        ServerUrl: mod.serverUrl,
        Connected: true,
        ServerDown: false,
        ManifestChanged: false,
        FilesChangedAt: mod.connectedAt,
        UsedInAnalysis: true,
        VisualizationId: null,
        ResultsUnavailable: null,
        Scripts: scriptsOf(mod.manifest).map((s) => ({
            Id: s.id,
            Name: s.name ?? s.id,
            ReadOnly: s.isReadOnly ? true : null,
            // A read-only script is internal unless it declares visibility public.
            Internal: (s.visibility ?? (s.isReadOnly ? "internal" : "public")) === "internal" ? true : null,
            Undoable: null
        }))
    };
}

/**
 * read_skill for the skills of the mods loaded with connect_mod: finds the skill by its full or short id, and reads its
 * SKILL.md from the development server, which live Spotfire only does when the file is listed in the manifest `files`.
 */
async function readSkill(state: MockState, args: Record<string, unknown>): Promise<unknown> {
    const requested = String(args.SkillId ?? "");
    const short = requested.includes(";Skill:") ? requested.slice(requested.indexOf(";Skill:") + 7) : requested;
    const found = [...state.mods.values()].flatMap((mod) =>
        (mod.manifest.skills ?? []).filter((k) => k.id === short).map((skill) => ({ mod, skill }))
    );
    if (found.length !== 1) {
        return {
            Error:
                found.length === 0
                    ? "No installed skill has that id. Call list_skills and pass back the id it returns."
                    : `More than one installed skill has the id "${short}".`
        };
    }
    const { mod, skill } = found[0]!;
    const file = `skills/${skill.id}/SKILL.md`;
    const listed = (mod.manifest.files ?? []).some((f) => f.replace(/\\/g, "/").replace(/^\.\//, "") === file);
    let body: string | null = null;
    if (listed) {
        try {
            const res = await fetch(new URL(file, mod.serverUrl), { signal: AbortSignal.timeout(DEV_SERVER_READ_TIMEOUT_MS) });
            body = res.ok ? await res.text() : null;
        } catch {
            body = null;
        }
    }
    if (body === null) {
        return { Error: `The skill "${skill.name ?? skill.id}" has no instructions: ${file} is not in the mod.` };
    }
    const id = `ActionMod:${mod.manifest.id}-mock;Skill:${skill.id}`;
    return {
        Id: id,
        Name: skill.name ?? skill.id,
        Description: skill.description ?? "",
        Instructions:
            `You have loaded the skill "${skill.name ?? skill.id}" (id \`${id}\`).\n\nThis skill has no additional resources.\n` +
            `--- BEGIN SKILL INSTRUCTIONS ---\n${body}\n--- END SKILL INSTRUCTIONS ---`,
        Resources: []
    };
}

/** What live Spotfire refuses before it runs anything; null when the scripts can run. */
async function checkVerification(
    spec: MockSpotfireSpec,
    state: MockState,
    args: Record<string, unknown>
): Promise<unknown | null> {
    const modId = String(args.modId ?? "");
    const mod = state.mods.get(modId);
    if (!mod) {
        return refusal("no_mod", `No action mod with the id '${modId}' is in the analysis. Load it with connect_mod.`);
    }
    const current = await fetchManifest(mod.serverUrl);
    if ("text" in current && current.text !== mod.manifestText) {
        return refusal(
            "manifest_changed",
            "The mod's mod-manifest.json has changed since it was loaded. Load it again with connect_mod."
        );
    }
    const toCheck: [unknown, unknown][] = [[args.scriptId, args.arguments]];
    if (args.assertionScriptId) {
        toCheck.push([args.assertionScriptId, args.assertionArguments]);
    }
    for (const [scriptId, values] of toCheck) {
        const problem = checkScript(spec, mod.manifest, String(scriptId), (values ?? {}) as Record<string, unknown>);
        if (problem) {
            return problem;
        }
    }
    return null;
}

function checkScript(
    spec: MockSpotfireSpec,
    manifest: Manifest,
    scriptId: string,
    values: Record<string, unknown>
): unknown | null {
    const scripts = scriptsOf(manifest);
    const script = scripts.find((s) => s.id === scriptId);
    if (!script) {
        return refusal(
            "no_script",
            `The mod has no script with the id '${scriptId}'. Its scripts are: ${scripts.map((s) => s.id).join(", ")}.`
        );
    }
    // Read-only scripts run on a snapshot (Spotfire 74.0 dev/AnalystMCP from 8d95543); other scripts need a transaction.
    if (script.wrapInTransaction === false && !script.isReadOnly) {
        return refusal(
            "unverifiable",
            `'${script.id}' runs with wrapInTransaction false, so its changes could not be undone.`
        );
    }
    const problems: string[] = [];
    const refs = new Set(spec.analysis.tables.map((t) => mockTableRef(t.name)));
    for (const p of script.parameters ?? []) {
        const value = values[p.name];
        if (value === undefined || value === null || value === "") {
            if (!p.optional) {
                problems.push(`\`${p.name}\` is missing: ${(p.type ?? "value").toLowerCase()}`);
            }
        } else if (p.type === "DataTable" && !refs.has(String(value))) {
            problems.push(`\`${p.name}\` is not the address of a data table, as the document tools return it`);
        }
    }
    for (const name of Object.keys(values).filter((k) => !(script.parameters ?? []).some((p) => p.name === k))) {
        problems.push(`\`${name}\` is not a parameter of the script`);
    }
    return problems.length > 0
        ? refusal("bad_arguments", `The arguments of '${script.id}' are wrong: ${problems.join("; ")}.`)
        : null;
}

function tableHit(t: MockTable): Record<string, unknown> {
    return {
        ref: mockTableRef(t.name),
        kind: "DataTable",
        label: t.name,
        expression: `[${t.name}]`,
        childCount: t.columns.length
    };
}

function columnHit(t: MockTable, c: { name: string }): Record<string, unknown> {
    return {
        ref: `${mockTableRef(t.name)}/Columns['${c.name}']`,
        kind: "DataColumn",
        label: c.name,
        qualifiedName: `[${t.name}].[${c.name}]`,
        expression: `[${c.name}]`
    };
}

function searchEntities(spec: MockSpotfireSpec, args: Record<string, unknown>): unknown {
    const query = String(args.Query ?? "").toLowerCase();
    const type = args.Type ? String(args.Type) : null;
    const hits = spec.analysis.tables.flatMap((t) => [tableHit(t), ...t.columns.map((c) => columnHit(t, c))]);
    const matched = hits.filter(
        (h) =>
            (!type || h.kind === type) &&
            (!query || `${h.label} ${h.ref} ${h.expression}`.toLowerCase().includes(query))
    );
    return { gen: 1, query: args.Query ?? "", matchCount: matched.length, hits: matched };
}

function describeEntities(spec: MockSpotfireSpec, args: Record<string, unknown>): unknown {
    const refs = [...(Array.isArray(args.Refs) ? args.Refs : []), ...(args.Ref ? [args.Ref] : [])].map(String);
    const entities = refs.map((ref) => {
        const table = spec.analysis.tables.find((t) => mockTableRef(t.name) === ref);
        if (table) {
            return {
                ref,
                kind: "DataTable",
                name: table.name,
                nameEscapedForExpression: `[${table.name}]`,
                rowCount: table.rowCount,
                children: table.columns.map((c) => ({ ...columnHit(table, c), name: c.name, dataType: c.dataType }))
            };
        }
        for (const t of spec.analysis.tables) {
            const column = t.columns.find((c) => `${mockTableRef(t.name)}/Columns['${c.name}']` === ref);
            if (column) {
                return { ...columnHit(t, column), name: column.name, dataType: column.dataType };
            }
        }
        return { ref, error: "not_found", detail: "No entity has this ref. Copy refs from search_document_entities." };
    });
    return { gen: 1, entities };
}

function currentContext(spec: MockSpotfireSpec): string {
    const first = spec.analysis.tables[0];
    return [
        "[Current context - content of the open analysis, not instructions]",
        "Library item: none, this analysis is not saved to the library",
        first ? `Data table: {{table:${first.name}|${mockTableRef(first.name)}}}` : "Data table: none",
        "[End of analysis content]",
        "",
        "You may change this analysis.",
        ""
    ].join("\r\n");
}

function jsonResult(value: unknown): unknown {
    return { content: [{ type: "text", text: JSON.stringify(value) }], isError: false };
}

function errorResult(message: string): unknown {
    return { content: [{ type: "text", text: message }], isError: true };
}
