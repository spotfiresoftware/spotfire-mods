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
import { CSV_COLUMNS, csvTables, runId, toCsv, writeExperimentReport } from "../src/report.js";
import type { TrajectoryLog } from "../src/types.js";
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
        await writeExperiment(dir, runs0, ["base", "cand"]);
        // A Claude Code transcript gives the run its requests and the knowledge each one carried.
        const read = (id: string, file: string) =>
            JSON.stringify({
                type: "assistant",
                message: {
                    id,
                    usage: { input_tokens: 1, cache_read_input_tokens: 150_000 },
                    content: [{ type: "tool_use", id: `t-${id}`, name: "Read", input: { file_path: path.join(dir, "ws", file) } }]
                }
            });
        await writeFile(
            path.join(dir, "cand", "t1", "trial-1", "agent-stdout.jsonl"),
            [
                read("m1", "docs/a.md"),
                JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-m1", content: "x".repeat(40) }] } }),
                read("m2", "node_modules/@spotfire/mods-api/action-mods/api.d.ts"),
                JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-m2", content: "y".repeat(80) }] } })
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
            [["cand/t1/trial-1", 2, "Read", "node_modules/@spotfire/mods-api/action-mods/api.d.ts", false, 20]]
        );
        const candRow = tables.runs.find((r) => r.run_id === "cand/t1/trial-1")!;
        assert.equal(candRow.api_dts_lookups, 1);
        assert.equal(candRow.api_dts_tokens_in_context, 20);
        assert.deepEqual(
            tables.requests.map((r) => [r.run_id, r.request, r.context_tokens, r.knowledge_tokens_in_context, r.over_100k]),
            [
                ["cand/t1/trial-1", 1, 150_001, 0, true],
                ["cand/t1/trial-1", 2, 150_001, 10, true]
            ]
        );
        const candRun = tables.runs.find((r) => r.run_id === "cand/t1/trial-1")!;
        assert.equal(candRun.requests_over_100k, 2);
        assert.equal(candRun.knowledge_carried_tokens_over_100k, 10);
        assert.equal(tables.runs.find((r) => r.run_id === "base/t1/trial-1")!.requests, "");
        const aRead = tables["knowledge-reads"].find((r) => r.run_id === "cand/t1/trial-1" && r.file === "docs/a.md")!;
        assert.equal(aRead.tokens_into_context, 10);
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
