/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { sha256 } from "./fsUtil.js";
import { spotfireFixtureDir } from "./paths.js";
import type { SpotfireCli } from "./spotfireCli.js";

/** The MCP server a run without the relay uses as Spotfire, e.g. the mock; on its default port. */
export const DEFAULT_SPOTFIRE_URL = "http://127.0.0.1:47811/mcp";

/**
 * The Spotfire tools agents may call. They read the analysis, or load and verify the mod, whose changes Spotfire
 * rolls back. Tools that change the shared analysis for good (configure_document_entity, invoke_document_verb,
 * run_action, open_analysis, ...) are hidden by the proxy, so one run cannot change what the next one sees.
 * Spotfire renamed three of them (TS-88542): both names are listed, so either build of Spotfire works.
 */
export const DEFAULT_AGENT_TOOLS = [
    "get_current_context",
    "overview",
    "document_overview",
    "describe_entity",
    "describe_document_entity",
    "search_entities",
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

/** Tools the harness itself calls through spotfire-cli, by the names spotfire-cli gives them. */
const REQUIRED_TOOLS = ["search_entities", "run_sql"];

type ToolCaller = Pick<SpotfireCli, "callTool">;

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
}

export class SpotfireNotReady extends Error {}

/**
 * Checks, through spotfire-cli, that live Spotfire can run the tasks: a client answers, offers the tools the harness
 * needs, and the open analysis has the fixture tables with the expected content.
 */
export async function prepareLiveSpotfire(opts: { cli: SpotfireCli; fixtureDir?: string }): Promise<LiveSpotfire> {
    const fixtureDir = opts.fixtureDir ?? spotfireFixtureDir;
    const expected = await readExpected(fixtureDir);
    let serverVersion: string;
    let listed: Set<string>;
    try {
        serverVersion = await opts.cli.version();
        listed = new Set(await opts.cli.listTools());
    } catch (e) {
        throw new SpotfireNotReady(
            `cannot reach Spotfire Analyst through ${opts.cli.exe}: ${(e as Error).message}. Start a non-Official ` +
                `build of Spotfire Analyst (sf-engr-dxp dev/AnalystMCP) and log in.`
        );
    }
    const missing = REQUIRED_TOOLS.filter((t) => !listed.has(t));
    if (missing.length > 0) {
        throw new SpotfireNotReady(`Spotfire does not offer ${missing.join(", ")} through spotfire-cli`);
    }
    const tables = await listTables(opts.cli);
    // Never run in someone's own analysis.
    const refusal = notFixtureAnalysis(tables, Object.keys(expected));
    if (refusal) {
        throw new SpotfireNotReady(refusal);
    }
    const problems = await checkFixture(opts.cli, tables, expected);
    if (problems.length > 0) {
        throw new SpotfireNotReady(
            `the open analysis does not have the fixture tables mods-eval expects: ${problems.join("; ")}. Open the ` +
                `fixture analysis; see "Set up Spotfire once" in the README for how to make one.`
        );
    }
    return {
        serverName: "Spotfire Analyst",
        serverVersion,
        tables,
        fixtureSha256: await fixtureHash(fixtureDir)
    };
}

/**
 * Why the harness must not run tasks in the open analysis, or null: it has data tables besides the fixture's, so it
 * is someone's own analysis (perhaps with fixture tables added by mistake), not the fixture analysis.
 */
export function notFixtureAnalysis(tables: Record<string, string>, fixtureTables: string[]): string | null {
    const others = Object.keys(tables).filter((name) => !fixtureTables.includes(name));
    if (others.length === 0) {
        return null;
    }
    return (
        `the open analysis has data tables besides ${fixtureTables.join(" and ")} (${others.join(", ")}): it is not ` +
        `the fixture analysis. Open the fixture analysis.`
    );
}

/**
 * Whether Spotfire still answers a tool call within `timeoutMs`. A modal dialog in Spotfire, e.g. a failed debug
 * assertion in a script's call, blocks its application thread, and with it every tool call.
 */
export async function spotfireResponds(cli: SpotfireCli, timeoutMs = 20_000): Promise<boolean> {
    try {
        return !(await cli.callTool("overview", {}, timeoutMs)).isError;
    } catch {
        return false;
    }
}

/** Problems with the fixture tables, e.g. after an agent changed the analysis; empty when they are as expected. */
export async function checkLiveFixture(opts: { cli: SpotfireCli; fixtureDir?: string }): Promise<string[]> {
    const expected = await readExpected(opts.fixtureDir ?? spotfireFixtureDir);
    try {
        return await checkFixture(opts.cli, await listTables(opts.cli), expected);
    } catch (e) {
        return [`cannot check the fixture tables: ${(e as Error).message}`];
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

async function searchTables(client: ToolCaller): Promise<SearchHit[]> {
    const hits: SearchHit[] = [];
    let cursor: number | undefined;
    do {
        const page = toolJson(
            await client.callTool("search_entities", {
                Type: "DataTable",
                ...(cursor ? { Cursor: cursor } : {})
            })
        ) as { hits?: SearchHit[]; nextCursor?: number | null };
        hits.push(...(page.hits ?? []).filter((h) => h.kind === "DataTable"));
        cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return hits;
}

async function listTables(client: ToolCaller): Promise<Record<string, string>> {
    const tables: Record<string, string> = {};
    for (const hit of await searchTables(client)) {
        tables[hit.label] ??= hit.ref;
    }
    return tables;
}

async function checkFixture(
    client: ToolCaller,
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
    problems.push(...(await modifiedFilters(client)));
    return problems;
}

/**
 * Filtering schemes with modified filters: the fixture analysis has none. A filter an agent's change left behind (e.g.
 * through Spotfire's assistant) would change what the next run's scripts see. Skipped where Spotfire can't tell.
 */
export async function modifiedFilters(client: ToolCaller): Promise<string[]> {
    let hits: { ref: string }[];
    try {
        hits = ((toolJson(await client.callTool("search_entities", { Type: "FilteringScheme" })) as { hits?: SearchHit[] }).hits ?? [])
            .filter((h) => h.kind === "FilteringScheme");
    } catch {
        return [];
    }
    const problems: string[] = [];
    for (const hit of hits) {
        let count: unknown;
        try {
            const described = toolJson(await client.callTool("describe_entity", { Ref: hit.ref })) as {
                entities?: { modifiedFilterCount?: unknown }[];
            };
            count = described.entities?.[0]?.modifiedFilterCount;
        } catch {
            continue;
        }
        if (typeof count === "number" && count > 0) {
            problems.push(`filtering scheme ${hit.ref} has ${count} modified filter(s); reset its filters`);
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
