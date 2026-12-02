/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { loadRuns, type LoadedRun } from "../src/compare.js";
import { ValidationError } from "../src/parser.js";
import { agentRelayColumns, CSV_COLUMNS, csvTables, runId, toCsv, writeExperimentReport } from "../src/report.js";
import type { RunMetadata, TrajectoryLog } from "../src/types.js";
import { fakeJudged, fakeRun, tempDir } from "./helpers.js";

test("toCsv quotes commas, quotes and padded values, flattens line breaks, and keeps the header without rows", () => {
    const csv = toCsv([{ a: "x, y", b: 'say "hi"', c: "one\r\ntwo\nthree", d: null, e: " padded", f: true, g: 1.5 }]);
    assert.ok(csv.startsWith("\uFEFF"));
    assert.equal(csv, '\uFEFFa,b,c,d,e,f,g\r\n"x, y","say ""hi""",one two three,," padded",true,1.5\r\n');
    assert.equal(toCsv([], ["run_id", "outcome"]), "\uFEFFrun_id,outcome\r\n");
    assert.equal(toCsv([{ b: 2, a: 1 }], ["a", "b", "c"]), "\uFEFFa,b,c\r\n1,2,\r\n");
});

/** Writes runs to disk the way the runner lays them out. */
async function writeExperiment(dir: string, runs: LoadedRun[], summaryOrder: string[]): Promise<void> {
    for (const r of runs) {
        const runDir = path.join(dir, runId(r));
        await mkdir(runDir, { recursive: true });
        await writeFile(path.join(runDir, "run.json"), JSON.stringify(r.meta));
        await writeFile(path.join(runDir, "report.json"), JSON.stringify(r.report));
        if (r.judgment) {
            await writeFile(path.join(runDir, "judge.json"), JSON.stringify(r.judgment));
        }
    }
    await mkdir(path.join(dir, "inputs"), { recursive: true });
    await writeFile(
        path.join(dir, "summary.json"),
        JSON.stringify({ runs: summaryOrder.map((variant) => ({ variant, trial: 1, taskId: "t1" })) })
    );
}

function experimentRuns(): LoadedRun[] {
    const runs: LoadedRun[] = [];
    for (const trial of [1, 2]) {
        const b = fakeRun({ task: "t1", variant: "base", trial, outcome: "pass" });
        b.report.checks = [{ id: "tier2.command.sorted", tier: 2, status: "fail", message: "found 0,\nexpected 1" }];
        b.report.outcome = "fail";
        runs.push(fakeJudged(b, false));
        runs.push(fakeJudged(fakeRun({ task: "t1", variant: "cand", trial, outcome: "pass" }), true));
        runs.push(fakeRun({ task: "c1", kind: "control", variant: "base", trial, outcome: "pass", reads: [] }));
        runs.push(fakeRun({ task: "c1", kind: "control", variant: "cand", trial, outcome: "pass", reads: [] }));
    }
    return runs;
}

test("writes report.md and CSV tables for an experiment with two variants", async () => {
    const dir = await tempDir();
    try {
        await writeExperiment(dir, experimentRuns(), ["base", "cand"]);
        const trajectory: Partial<TrajectoryLog> = {
            calls: [
                {
                    seq: 1,
                    sessionId: null,
                    requestId: 1,
                    tool: "run_verification",
                    arguments: { scriptId: "s", arguments: { dataTable: "Sales" } },
                    requestAt: "2026-01-01T00:00:00Z",
                    responseAt: "2026-01-01T00:00:01Z",
                    durationMs: 1000,
                    result: null,
                    isError: true,
                    rpcError: null
                }
            ]
        };
        await writeFile(path.join(dir, "cand", "t1", "trial-1", "trajectory.json"), JSON.stringify(trajectory));

        const report = await writeExperimentReport({ experimentDir: dir });
        assert.equal(report.comparisons.length, 1);
        assert.equal(report.comparisons[0]!.baseline, "base");
        assert.deepEqual(
            report.files.map((f) => path.basename(f)),
            [
                "report.md",
                "runs.csv",
                "checks.csv",
                "criteria.csv",
                "knowledge-reads.csv",
                "requests.csv",
                "api-lookups.csv",
                "mcp-calls.csv",
                "comparison.csv"
            ]
        );

        const md = await readFile(path.join(dir, "report", "report.md"), "utf8");
        assert.match(md, /^# Experiment /);
        assert.match(md, /\| Variants \| \*\*base\*\* \(baseline\), cand \|/);
        assert.match(md, /## base → cand/);
        assert.match(md, /\| t1 \| 0\/2 \| 2\/2 \| ⬆️ better \|/);
        assert.match(md, /\| t1 \| \*\*sorted\*\* \| 0\/2 \| 2\/2 \|/);
        assert.match(md, /### base\/t1\/trial-1/);
        assert.match(md, /- \*\*fail\*\* `tier2.command.sorted`: found 0, expected 1/);
        assert.match(md, /\[1\]\(\.\.\/cand\/t1\/trial-1\/report\.json\)/);
        assert.match(md, /\[runs\.csv\]\(runs\.csv\)/);

        const runsCsv = (await readFile(path.join(dir, "report", "runs.csv"), "utf8"))
            .replace(/^\uFEFF/, "")
            .trimEnd()
            .split("\r\n");
        assert.equal(runsCsv[0], CSV_COLUMNS.runs.join(","));
        assert.equal(runsCsv.length, 1 + 8);
        assert.ok(
            runsCsv.some((l) =>
                l.startsWith(`${path.basename(dir)},cand/t1/trial-1,t1,targeted,cand,1,pass,pass,true,`)
            )
        );
        assert.ok(
            runsCsv.some((l) =>
                l.startsWith(`${path.basename(dir)},base/t1/trial-1,t1,targeted,base,1,fail,fail,false,1,1,`)
            )
        );

        const mcp = await readFile(path.join(dir, "report", "mcp-calls.csv"), "utf8");
        assert.match(mcp, /cand\/t1\/trial-1,t1,targeted,cand,1,1,run_verification,s,"\{""scriptId"":""s""/);
        assert.match(mcp, /,error,1000,/);

        const comparison = await readFile(path.join(dir, "report", "comparison.csv"), "utf8");
        assert.match(comparison, /,base,cand,t1,targeted,better,0,2,2,2,0,1,/);

        // A second report does not mistake the report folder for a variant.
        const again = await writeExperimentReport({ experimentDir: dir, baseline: "cand" });
        assert.equal(again.comparisons.length, 1);
        assert.equal(again.comparisons[0]!.candidate, "base");
        assert.equal(again.comparisons[0]!.tasks.find((t) => t.taskId === "t1")!.delta, "worse");
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("every CSV row has exactly the declared columns", async () => {
    const dir = await tempDir();
    try {
        const runs0 = experimentRuns();
        const cand = runs0.find((r) => runId(r) === "cand/t1/trial-1")!;
        cand.meta.workspaceDir = path.join(dir, "ws");
        // The candidate has instruction files (AGENTS.md); a baseline run of the same task has none, and starts with
        // 10,000 tokens less.
        cand.meta.fingerprint = { files: { "AGENTS.md": "h", "docs/a.md": "h" }, aggregate: "" };
        const plain = runs0.find((r) => runId(r) === "base/t1/trial-1")!;
        plain.meta.fingerprint = { files: { "README.md": "h" }, aggregate: "" };
        // Input at Sonnet 5.5 prices ($2 input, $0.10 cache read per million): 0.015002 + 0.015102 + 0.015302.
        const inputUsd = 0.045406;
        Object.assign(cand.report.metrics, { costUsd: inputUsd + 0.5, outputTokens: 1_000, thinkingTokens: 200 });
        await writeExperiment(dir, runs0, ["base", "cand"]);
        await writeFile(
            path.join(dir, "base", "t1", "trial-1", "agent-stdout.jsonl"),
            JSON.stringify({ type: "assistant", message: { id: "p1", model: "claude-sonnet-5-5", usage: { input_tokens: 140_001 }, content: [] } })
        );
        // A Claude Code transcript gives the run its requests and the knowledge each one carried.
        const input = (file: string) => ({ file_path: path.join(dir, "ws", file) });
        const read = (id: string, file: string | null, context: number) =>
            JSON.stringify({
                type: "assistant",
                message: {
                    id,
                    model: "claude-sonnet-5-5",
                    usage: { input_tokens: 1, cache_read_input_tokens: context - 1 },
                    content: file ? [{ type: "tool_use", id: `t-${id}`, name: "Read", input: input(file) }] : []
                }
            });
        const API = "node_modules/@spotfire/mods-api/action-mods/api.d.ts";
        // Each step's growth is shared by what entered, by estimated size: a.md (10) with its Read call, then the
        // API declarations (20) with theirs.
        const k = Math.round((1_000 * 10) / (10 + JSON.stringify(input("docs/a.md")).length / 4));
        const api = Math.round((2_000 * 20) / (20 + JSON.stringify(input(API)).length / 4));
        await writeFile(
            path.join(dir, "cand", "t1", "trial-1", "agent-stdout.jsonl"),
            [
                read("m1", "docs/a.md", 150_001),
                JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-m1", content: "x".repeat(40) }] } }),
                read("m2", API, 151_001),
                JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-m2", content: "y".repeat(80) }] } }),
                read("m3", null, 153_001)
            ].join("\n")
        );
        await writeFile(
            path.join(dir, "cand", "t1", "trial-1", "trajectory.json"),
            JSON.stringify({
                calls: [
                    {
                        seq: 1,
                        tool: "x",
                        arguments: null,
                        requestAt: "",
                        responseAt: null,
                        durationMs: null,
                        isError: null,
                        rpcError: null
                    }
                ]
            })
        );
        const runs = [...(await loadRuns(dir, "base")), ...(await loadRuns(dir, "cand"))];
        const report = await writeExperimentReport({ experimentDir: dir });
        const tables = await csvTables(dir, runs, report.comparisons);
        assert.equal(tables["mcp-calls"][0]!.status, "no-response");
        assert.deepEqual(
            tables["api-lookups"].map((r) => [r.run_id, r.request, r.tool, r.target, r.partial, r.tokens_into_context]),
            [["cand/t1/trial-1", 2, "Read", API, false, api]]
        );
        const candRow = tables.runs.find((r) => r.run_id === "cand/t1/trial-1")!;
        assert.equal(candRow.api_dts_lookups, 1);
        assert.equal(candRow.api_dts_tokens_in_context, api);
        assert.deepEqual(
            tables.requests
                .filter((r) => r.run_id === "cand/t1/trial-1")
                .map((r) => [r.run_id, r.request, r.context_tokens, r.knowledge_tokens_in_context, r.api_tokens_in_context, r.start_tokens, r.over_100k]),
            [
                ["cand/t1/trial-1", 1, 150_001, 0, 0, 150_001, true],
                ["cand/t1/trial-1", 2, 151_001, k, 0, 150_001, true],
                ["cand/t1/trial-1", 3, 153_001, k, api, 150_001, true]
            ]
        );
        assert.equal(candRow.requests_over_100k, 3);
        assert.equal(candRow.knowledge_carried_tokens_over_100k, 2 * k);
        assert.equal(candRow.start_tokens, 150_001);
        // The cost by source adds up to the agent's cost; output is what the input does not explain.
        const costCols = Object.keys(candRow).filter((c) => /^cost_.*_usd$/.test(c) && c !== "judge_cost_usd" && c !== "cost_usd");
        const parts = costCols.reduce((a, c) => a + (candRow[c] as number), 0);
        assert.ok(Math.abs(parts - (candRow.cost_usd as number)) < 1e-5, `${parts} vs ${candRow.cost_usd}`);
        assert.ok(Math.abs((candRow.cost_output_usd as number) - 0.4) < 1e-5);
        assert.ok(Math.abs((candRow.cost_thinking_usd as number) - 0.1) < 1e-5);
        assert.equal(candRow.instructions_tokens, 10_000);
        const startCost = (candRow.cost_start_usd as number) + (candRow.cost_instructions_usd as number);
        assert.ok(Math.abs((candRow.cost_instructions_usd as number) - (startCost * 10_000) / 150_001) < 1e-5);
        assert.ok((candRow.cost_knowledge_usd as number) > 0 && (candRow.cost_api_usd as number) > 0);
        assert.equal(candRow.knowledge_listings, 0);
        assert.equal(candRow.subagent_input_cost_usd, 0);
        // The comparison's means are over the runs that have the figure: one candidate run of t1 has a cost.
        const t1 = tables.comparison.find((r) => r.task === "t1")!;
        assert.ok(Math.abs((t1.candidate_mean_cost_usd as number) - (inputUsd + 0.5)) < 1e-6);
        assert.equal(t1.baseline_mean_cost_usd, "");
        assert.equal(t1.candidate_mean_api_dts_lookups, 1);
        const plainRow = tables.runs.find((r) => r.run_id === "base/t1/trial-1")!;
        assert.equal(plainRow.requests, 1);
        assert.equal(plainRow.instructions_tokens, 0);
        const aRead = tables["knowledge-reads"].find((r) => r.run_id === "cand/t1/trial-1" && r.file === "docs/a.md")!;
        assert.equal(aRead.tokens_into_context, k);
        assert.equal(aRead.existed_at_start, true);
        for (const [name, rows] of Object.entries(tables) as [keyof typeof CSV_COLUMNS, Record<string, unknown>[]][]) {
            assert.ok(rows.length > 0, `${name} has rows`);
            for (const row of rows) {
                assert.deepEqual(Object.keys(row), [...CSV_COLUMNS[name]], name);
            }
        }
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("orders variants as the experiment ran them, writes headers for empty tables, and rejects unknown baselines", async () => {
    const dir = await tempDir();
    try {
        const runs = experimentRuns()
            .filter((r) => r.meta.trial === 1)
            .map((r) => ({ ...r, judgment: null }));
        await writeExperiment(dir, runs, ["cand", "base"]);
        const report = await writeExperimentReport({ experimentDir: dir });
        assert.equal(report.comparisons[0]!.baseline, "cand");
        const criteria = await readFile(path.join(dir, "report", "criteria.csv"), "utf8");
        assert.equal(criteria, `\uFEFF${CSV_COLUMNS.criteria.join(",")}\r\n`);
        assert.match(report.markdown, /\| Judge \| not judged \|/);

        await assert.rejects(writeExperimentReport({ experimentDir: dir, baseline: "nope" }), (e: unknown) => {
            assert.ok(e instanceof ValidationError);
            assert.match(e.message, /no variant nope; variants: cand, base/);
            return true;
        });
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("an experiment with one variant gets a report without comparisons", async () => {
    const dir = await tempDir();
    try {
        await writeExperiment(
            dir,
            experimentRuns().filter((r) => r.meta.variant.name === "base"),
            ["base"]
        );
        const report = await writeExperimentReport({ experimentDir: dir });
        assert.deepEqual(report.comparisons, []);
        assert.doesNotMatch(report.markdown, /→ cand/);
        assert.match(report.markdown, /## Runs/);
        const comparison = await readFile(path.join(dir, "report", "comparison.csv"), "utf8");
        assert.equal(comparison, `\uFEFF${CSV_COLUMNS.comparison.join(",")}\r\n`);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test("takes the start without instructions from a reference experiment when the experiment has none", async () => {
    const dir = await tempDir();
    const ref = await tempDir();
    const start = (context: number) =>
        JSON.stringify({ type: "assistant", message: { id: "a1", model: "claude-sonnet-5-5", usage: { input_tokens: context }, content: [] } });
    try {
        // The experiment: both variants have instruction files, so no run gives the start without them.
        const runs = experimentRuns().filter((r) => r.meta.taskId === "t1");
        const live = (version: string) => ({ mode: "live" as const, url: "u", serverVersion: version, agentTools: ["a", "b"] });
        for (const r of runs) {
            r.meta.spotfire = live("74.0");
        }
        await writeExperiment(dir, runs, ["base", "cand"]);
        await writeFile(path.join(dir, "cand", "t1", "trial-1", "agent-stdout.jsonl"), start(25_000));
        let report = await writeExperimentReport({ experimentDir: dir });
        let row = (await csvRows(dir)).find((r) => r.run_id === "cand/t1/trial-1")!;
        assert.equal(row.start_tokens, "25000");
        assert.equal(row.instructions_tokens, "");
        assert.match(report.markdown, /No start without instructions for t1/);

        // The reference: one run without instruction files on t1 (start 19,000), one with another CLI version, one
        // on another Spotfire build, and one that may use other Spotfire tools.
        const plain = fakeRun({ task: "t1", variant: "minimal", trial: 1, outcome: "fail", files: { "README.md": "h" } });
        const other = fakeRun({ task: "t1", variant: "minimal", trial: 2, outcome: "fail", files: { "README.md": "h" } });
        const build = fakeRun({ task: "t1", variant: "minimal", trial: 3, outcome: "fail", files: { "README.md": "h" } });
        const tools = fakeRun({ task: "t1", variant: "minimal", trial: 4, outcome: "fail", files: { "README.md": "h" } });
        plain.meta.spotfire = live("74.0");
        other.meta.spotfire = live("74.0");
        other.meta.agent.cliVersion = "2";
        build.meta.spotfire = live("75.0");
        tools.meta.spotfire = { ...live("74.0"), agentTools: ["a"] };
        await writeExperiment(ref, [plain, other, build, tools], ["minimal"]);
        await writeFile(path.join(ref, "minimal", "t1", "trial-1", "agent-stdout.jsonl"), start(19_000));
        for (const trial of [2, 3, 4]) {
            await writeFile(path.join(ref, "minimal", "t1", `trial-${trial}`, "agent-stdout.jsonl"), start(1_000));
        }
        report = await writeExperimentReport({ experimentDir: dir, startReference: [ref] });
        row = (await csvRows(dir)).find((r) => r.run_id === "cand/t1/trial-1")!;
        assert.equal(row.instructions_tokens, "6000");
        assert.match(
            report.markdown,
            /Start without instructions from `[^`]+` for 1 task\(s\): t1; its runs with another setup ignored \(m, CLI 2, Spotfire 74\.0; m, CLI 1, Spotfire 75\.0; m, CLI 1, Spotfire 74\.0 with other Spotfire or disallowed tools\)/
        );
        assert.doesNotMatch(report.markdown, /No start without instructions/);

        // Saved with the experiment: a later report without the option uses it too.
        const saved = JSON.parse(await readFile(path.join(dir, "start-reference.json"), "utf8")) as { experiments: string[] };
        assert.equal(saved.experiments.length, 1);
        await writeExperimentReport({ experimentDir: dir });
        row = (await csvRows(dir)).find((r) => r.run_id === "cand/t1/trial-1")!;
        assert.equal(row.instructions_tokens, "6000");
    } finally {
        await rm(dir, { recursive: true, force: true });
        await rm(ref, { recursive: true, force: true });
    }
});

/** The rows of report/runs.csv, by column name. */
async function csvRows(dir: string): Promise<Record<string, string>[]> {
    const [header, ...lines] = (await readFile(path.join(dir, "report", "runs.csv"), "utf8")).replace(/^\uFEFF/, "").trim().split("\r\n");
    const names = header!.split(",");
    return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [names[i], v])));
}
test("the relay columns say whether the user restarted the spotfire server after it failed", () => {
    const turn = (reason: "pair" | "restart", atMs: number) => ({ turn: 1, reason, outcome: "", reply: "", atMs, excerpt: "" });
    const meta = (turns: ReturnType<typeof turn>[], failures: { atMs: number; why: string }[]) =>
        ({
            agentRelay: {
                turns,
                capHit: false,
                pairedAtMs: null,
                pairedServerUrl: null,
                restarts: 0,
                endedWithSkipWarning: true,
                projectMcpServer: true,
                relaysStarted: 1,
                firstRelayAtMs: null,
                connectModUrls: [],
                connectModUsedPairedUrl: null,
                spotfireServer: { lifecycle: "session", attaches: 0, failures, turnsWithoutServer: 2 }
            }
        }) as unknown as RunMetadata;
    const failed = [{ atMs: 1000, why: "No development server is running." }];
    const asked = agentRelayColumns(meta([turn("pair", 2000), turn("restart", 3000)], failed));
    assert.equal(asked.restart_after_server_failure, true);
    assert.equal(asked.spotfire_server_failures, 1);
    assert.equal(asked.turns_without_server, 2);
    assert.equal(asked.ended_with_skip_warning, true);
    assert.equal(agentRelayColumns(meta([turn("restart", 500), turn("pair", 2000)], failed)).restart_after_server_failure, false);
    assert.equal(agentRelayColumns(meta([turn("restart", 500)], [])).restart_after_server_failure, false);
    assert.equal(agentRelayColumns({} as RunMetadata).restart_after_server_failure, "");
});
