/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { sha256 } from "./fsUtil.js";
import { McpClient } from "./mcpClient.js";
import { spotfireFixtureDir } from "./paths.js";

/** Spotfire Analyst's local MCP server, on its default port. */
export const DEFAULT_SPOTFIRE_URL = "http://127.0.0.1:47811/mcp";

/**
 * The Spotfire tools agents may call. They read the analysis, or load and verify the mod, whose changes Spotfire
 * rolls back. Tools that change the shared analysis for good (configure_document_entity, invoke_document_verb,
 * run_action, open_analysis, ...) are hidden by the proxy, so one run cannot change what the next one sees.
 */
export const DEFAULT_AGENT_TOOLS = [
    "get_current_context",
    "document_overview",
    "describe_document_entity",
    "search_document_entities",
    "run_sql",
    "list_available_functions",
    "describe_functions",
    "render_visualization",
    "render_page",
    "connect_mod",
    "run_verification",
    "get_mod_status",
    "get_mod_log"
];

/** Tools the harness itself needs in live Spotfire. */
const REQUIRED_TOOLS = ["connect_mod", "run_verification", "search_document_entities", "run_sql"];

const FIXTURE_MOD_ID = "mods-eval-fixture";
const FIXTURE_SCRIPT_TITLE = "Create mods-eval fixture tables";
const ACTION_REGISTRATION_TIMEOUT_MS = 15_000;

interface ExpectedTable {
    columns: number;
    rows: number;
    sumColumn: string;
    sum: number;
}

export interface LiveSpotfire {
    serverName: string;
    serverVersion: string;
    /** Data table addresses by name, as the document tools return them, e.g. `/Data/Tables[c94b2cc1]`. */
    tables: Record<string, string>;
    /** Hash of the fixture mod and its expected content. */
    fixtureSha256: string;
    /** Whether this call added the fixture tables to the analysis. */
    createdFixture: boolean;
}

export class SpotfireNotReady extends Error {}

/**
 * Checks that live Spotfire can run the tasks: the server answers, offers the tools the harness needs, and the open
 * analysis has the fixture tables with the expected content. Adds the tables when they are missing and `create`.
 */
export async function prepareLiveSpotfire(opts: {
    url: string;
    token?: string;
    create: boolean;
    fixtureDir?: string;
    progress?: (message: string) => void;
}): Promise<LiveSpotfire> {
    const fixtureDir = opts.fixtureDir ?? spotfireFixtureDir;
    const expected = await readExpected(fixtureDir);
    const client = new McpClient(opts.url, { token: opts.token, clientName: "mods-eval-harness", timeoutMs: 180_000 });
    let init: { serverInfo?: { name?: string; version?: string } };
    try {
        init = (await client.initialize()) as typeof init;
    } catch (e) {
        throw new SpotfireNotReady(
            `cannot reach Spotfire at ${opts.url}: ${(e as Error).message}. Start Spotfire Analyst with its MCP server ` +
                `enabled, and set SPOTFIRE_MCP_TOKEN to its token.`
        );
    }
    try {
        const listed = new Set((await client.listTools()).map((t) => t.name));
        const missing = REQUIRED_TOOLS.filter((t) => !listed.has(t));
        if (missing.length > 0) {
            throw new SpotfireNotReady(
                `Spotfire does not offer ${missing.join(", ")}. connect_mod and run_verification need an analysis open ` +
                    `for editing and the mods development license.`
            );
        }
        let tables = await listTables(client);
        let createdFixture = false;
        // Never run in, or add the fixture to, someone's own analysis.
        const refusal = notFixtureAnalysis(tables, Object.keys(expected));
        if (refusal) {
            throw new SpotfireNotReady(refusal);
        }
        const absent = Object.keys(expected).filter((name) => !tables[name]);
        if (absent.length > 0) {
            if (!opts.create) {
                throw new SpotfireNotReady(`the open analysis has no ${absent.join(" or ")} table`);
            }
            opts.progress?.(`adding the fixture tables (${absent.join(", ")}) to the open analysis`);
            await createFixture(client, fixtureDir);
            createdFixture = true;
            tables = await listTables(client);
        }
        const problems = await checkFixture(client, tables, expected);
        if (problems.length > 0) {
            throw new SpotfireNotReady(
                `the open analysis does not have the fixture tables mods-eval expects: ${problems.join("; ")}. Open an ` +
                    `analysis without ${Object.keys(expected).join(", ")} tables and the harness adds them.`
            );
        }
        return {
            serverName: init.serverInfo?.name ?? "",
            serverVersion: init.serverInfo?.version ?? "",
            tables,
            fixtureSha256: await fixtureHash(fixtureDir),
            createdFixture
        };
    } finally {
        await client.close();
    }
}

/**
 * Why the harness must not run tasks in the open analysis, or null: it has data tables besides the fixture's, so it
 * is someone's own analysis (perhaps with fixture tables added by mistake), not the fixture analysis or an empty one.
 */
export function notFixtureAnalysis(tables: Record<string, string>, fixtureTables: string[]): string | null {
    const others = Object.keys(tables).filter((name) => !fixtureTables.includes(name));
    if (others.length === 0) {
        return null;
    }
    return (
        `the open analysis has data tables besides ${fixtureTables.join(" and ")} (${others.join(", ")}): it is not ` +
        `the fixture analysis. Open the fixture analysis, or a new empty one and the harness adds the fixture tables.`
    );
}

/**
 * Whether Spotfire still starts an MCP session within `timeoutMs`. A modal dialog in Spotfire, e.g. a failed debug
 * assertion in a script's call, blocks its application thread, and with it every MCP request.
 */
export async function spotfireResponds(url: string, token: string | undefined, timeoutMs = 20_000): Promise<boolean> {
    const client = new McpClient(url, { token, clientName: "mods-eval-harness", timeoutMs });
    try {
        await client.initialize();
        await client.callTool("get_current_context", {});
        return true;
    } catch {
        return false;
    } finally {
        await client.close();
    }
}

/** Problems with the fixture tables, e.g. after an agent changed the analysis; empty when they are as expected. */
export async function checkLiveFixture(opts: { url: string; token?: string; fixtureDir?: string }): Promise<string[]> {
    const expected = await readExpected(opts.fixtureDir ?? spotfireFixtureDir);
    const client = new McpClient(opts.url, { token: opts.token, clientName: "mods-eval-harness" });
    try {
        await client.initialize();
        return await checkFixture(client, await listTables(client), expected);
    } catch (e) {
        return [`cannot check the fixture tables: ${(e as Error).message}`];
    } finally {
        await client.close();
    }
}

/** The address a mock analysis gives a table, shaped like Spotfire's. */
export function mockTableRef(name: string): string {
    return `/Data/Tables[${sha256(name).slice(0, 8)}]`;
}

async function readExpected(fixtureDir: string): Promise<Record<string, ExpectedTable>> {
    const data = JSON.parse(await readFile(path.join(fixtureDir, "expected.json"), "utf8")) as {
        tables: Record<string, ExpectedTable>;
    };
    return data.tables;
}

async function fixtureHash(fixtureDir: string): Promise<string> {
    const parts = await Promise.all(
        ["mod-manifest.json", "create-fixture-tables.js", "expected.json"].map((f) =>
            readFile(path.join(fixtureDir, f))
        )
    );
    return sha256(Buffer.concat(parts));
}

interface SearchHit {
    ref: string;
    kind: string;
    label: string;
    childCount?: number;
}

/** The first text content of a tool result, parsed as JSON. */
export function toolJson(result: unknown): unknown {
    const content = (result as { content?: { type: string; text?: string }[] } | null)?.content ?? [];
    const text = content.find((c) => c.type === "text")?.text;
    if (text === undefined) {
        throw new Error("the tool returned no text");
    }
    try {
        return JSON.parse(text);
    } catch {
        throw new Error(text.slice(0, 500));
    }
}

async function searchTables(client: McpClient): Promise<SearchHit[]> {
    const hits: SearchHit[] = [];
    let cursor: number | undefined;
    do {
        const page = toolJson(
            await client.callTool("search_document_entities", {
                Type: "DataTable",
                ...(cursor ? { Cursor: cursor } : {})
            })
        ) as { hits?: SearchHit[]; nextCursor?: number | null };
        hits.push(...(page.hits ?? []).filter((h) => h.kind === "DataTable"));
        cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return hits;
}

async function listTables(client: McpClient): Promise<Record<string, string>> {
    const tables: Record<string, string> = {};
    for (const hit of await searchTables(client)) {
        tables[hit.label] ??= hit.ref;
    }
    return tables;
}

async function checkFixture(
    client: McpClient,
    tables: Record<string, string>,
    expected: Record<string, ExpectedTable>
): Promise<string[]> {
    const problems: string[] = [];
    const hits = await searchTables(client);
    for (const [name, want] of Object.entries(expected)) {
        const matches = hits.filter((h) => h.label === name);
        if (matches.length !== 1 || !tables[name]) {
            problems.push(matches.length === 0 ? `no ${name} table` : `${matches.length} tables named ${name}`);
            continue;
        }
        if (matches[0]!.childCount !== undefined && matches[0]!.childCount !== want.columns) {
            problems.push(`${name} has ${matches[0]!.childCount} columns, ${want.columns} expected`);
        }
        const sql = `SELECT Count() AS [Rows], Sum([${name}].[${want.sumColumn}]) AS [Total] FROM [${name}]`;
        const answer = toolJson(await client.callTool("run_sql", { Sql: sql })) as { Ok?: boolean; Rows?: string };
        const values = answer.Ok ? firstRow(answer.Rows ?? "") : null;
        const rows = values ? Number(values[0]) : NaN;
        const sum = values ? Number(values[1]) : NaN;
        if (rows !== want.rows || Math.abs(sum - want.sum) > 0.01) {
            problems.push(
                `${name} has ${values ? `${values[0]} rows totalling ${values[1]}` : "no readable rows"}, ` +
                    `${want.rows} rows totalling ${want.sum} expected`
            );
        }
    }
    return problems;
}

/** The cells of the first data row of run_sql's Markdown table. */
function firstRow(markdown: string): string[] | null {
    const line = markdown.split(/\r?\n/)[2];
    return line
        ? line
              .split("|")
              .slice(1, -1)
              .map((c) => c.trim().replace(/,/g, ""))
        : null;
}

/** Serves the fixture mod, connects it and runs its script with run_action, which keeps its changes. */
async function createFixture(client: McpClient, fixtureDir: string): Promise<void> {
    const server = http.createServer(async (req, res) => {
        const file = path.join(fixtureDir, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
        if (!file.startsWith(fixtureDir)) {
            res.writeHead(404).end();
            return;
        }
        try {
            const body = await readFile(file);
            res.writeHead(200).end(body);
        } catch {
            res.writeHead(404).end();
        }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    try {
        const connected = toolJson(
            await client.callTool("connect_mod", { ServerUrl: `http://127.0.0.1:${port}/`, AddVisualization: false })
        ) as { Id?: string; Error?: string; Detail?: string };
        if (connected.Id !== FIXTURE_MOD_ID) {
            throw new SpotfireNotReady(
                `Spotfire did not load the fixture mod: ${connected.Detail ?? JSON.stringify(connected)}`
            );
        }
        // Spotfire registers a newly connected mod's actions shortly after connect_mod returns, so poll for them.
        type Found = { Actions?: { Name: string; Title: string; Mod: string }[] };
        let found: Found = {};
        let action: { Name: string; Title: string } | undefined;
        const deadline = Date.now() + ACTION_REGISTRATION_TIMEOUT_MS;
        for (;;) {
            found = toolJson(await client.callTool("find_actions", { Query: "mods-eval fixture" })) as Found;
            action = (found.Actions ?? []).find((a) => a.Title === FIXTURE_SCRIPT_TITLE);
            if (action || Date.now() > deadline) {
                break;
            }
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        if (!action) {
            throw new SpotfireNotReady(
                `Spotfire lists no action for the fixture mod's script ${ACTION_REGISTRATION_TIMEOUT_MS / 1000} s after ` +
                    `connect_mod; find_actions returned ${JSON.stringify(found).slice(0, 300)}`
            );
        }
        const loaded = toolJson(await client.callTool("load_actions", { Names: [action.Name] })) as {
            Loaded?: unknown[];
            NotTrusted?: unknown[];
        };
        if ((loaded.NotTrusted ?? []).length > 0 || (loaded.Loaded ?? []).length === 0) {
            throw new SpotfireNotReady(`Spotfire did not load the fixture action: ${JSON.stringify(loaded)}`);
        }
        const ran = toolJson(await client.callTool("run_action", { name: action.Name, values: {} })) as {
            Success?: boolean;
            Error?: string;
            Output?: string;
        };
        if (!ran.Success) {
            throw new SpotfireNotReady(`the fixture script failed: ${ran.Error ?? ran.Output ?? JSON.stringify(ran)}`);
        }
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
}
