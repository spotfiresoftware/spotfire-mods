/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { MAX_REPLAYS, replayCandidates } from "../src/evaluator.js";
import { ORIGINAL_REPORT, regradeExperiment } from "../src/regrade.js";
import type { McpCheck, TrajectoryEntry, TrajectoryLog } from "../src/types.js";
import { tempDir } from "./helpers.js";

function call(seq: number, args: unknown, text: string): TrajectoryEntry {
    return {
        seq,
        sessionId: "s",
        requestId: seq,
        tool: "run_verification",
        arguments: args,
        requestAt: "",
        responseAt: "",
        durationMs: 1,
        result: { content: [{ type: "text", text }] },
        isError: false,
        rpcError: null
    };
}

function trajectory(calls: TrajectoryEntry[]): TrajectoryLog {
    return { upstreamUrl: "", startedAt: "", stoppedAt: "", initializeSeen: true, listedTools: null, calls, methodCounts: {}, httpErrors: [] };
}

const ROLES = { readOnly: ["growth"], action: [], skills: ["g"], assertion: [], scripts: ["growth"] };

test("which: any replays the agent's distinct calls newest first, at most MAX_REPLAYS", () => {
    const calls = [1, 2, 3, 4, 5, 6, 7].map((n) => call(n, { scriptId: "growth", arguments: { year: n }, render: true }, "{}"));
    calls.push(call(8, { scriptId: "growth", arguments: { year: 7 } }, "{}"));
    const spec: McpCheck = {
        name: "x",
        tool: "run_verification",
        arguments: {},
        replayAgentCall: { match: [{ path: "scriptId", equals: "growth" }], which: "any" },
        expect: []
    };
    const any = replayCandidates(trajectory(calls), spec, ROLES);
    assert.deepEqual(any.map((c) => c.seq), [8, 6, 5, 4, 3].slice(0, MAX_REPLAYS));
    assert.equal(any[0]!.args.render, undefined);
    const last = replayCandidates(trajectory(calls), { ...spec, replayAgentCall: { match: spec.replayAgentCall!.match } }, ROLES);
    assert.deepEqual(last.map((c) => c.seq), [8]);
});

test("a call Spotfire refused for its arguments is not replayed", () => {
    const refused = JSON.stringify({ Error: "bad_arguments", Detail: "`topDriverName` is missing: text." });
    const calls = [call(1, { scriptId: "growth", arguments: { from: 2024 } }, "{}"), call(2, { scriptId: "growth", arguments: { from: "" } }, refused)];
    const spec: McpCheck = { name: "x", tool: "run_verification", arguments: {}, replayAgentCall: { match: [], which: "any" }, expect: [] };
    assert.deepEqual(replayCandidates(trajectory(calls), spec, ROLES).map((c) => c.seq), [1]);
});

test("which: any does not replay a script the agent marked for verification only", () => {
    const calls = [call(1, { scriptId: "growth", arguments: {} }, "{}"), call(2, { scriptId: "verify-twice", arguments: {} }, "{}")];
    const spec: McpCheck = { name: "x", tool: "run_verification", arguments: {}, replayAgentCall: { match: [], which: "any" }, expect: [] };
    const roles = { ...ROLES, scripts: ["growth", "verify-twice"], verificationOnly: ["verify-twice"] };
    assert.deepEqual(replayCandidates(trajectory(calls), spec, roles).map((c) => c.seq), [1]);
});

test("which: each replays the agent's last call of each script still in its mod", () => {
    const calls = [
        call(1, { scriptId: "page", arguments: { n: 1 } }, "{}"),
        call(2, { scriptId: "growth", arguments: {} }, "{}"),
        call(3, { scriptId: "tmp-probe", arguments: {} }, "{}"),
        call(4, { scriptId: "page", arguments: { n: 2 } }, "{}")
    ];
    const spec: McpCheck = { name: "x", tool: "run_verification", arguments: {}, replayAgentCall: { match: [], which: "each" }, expect: [] };
    const each = replayCandidates(trajectory(calls), spec, { ...ROLES, action: ["page"], scripts: ["growth", "page"] });
    assert.deepEqual(each.map((c) => [c.seq, c.args.scriptId]), [[4, "page"], [2, "growth"]]);
    // A script the agent marked for verification only (e.g. one that runs the mod twice itself) is not replayed.
    const product = replayCandidates(trajectory(calls), spec, {
        ...ROLES,
        action: ["page"],
        scripts: ["growth", "page"],
        verificationOnly: ["growth"]
    });
    assert.deepEqual(product.map((c) => c.args.scriptId), ["page"]);
});

const OLD_TASK = `id: t
kind: targeted
prompt: Ask for growth.
startingRepoSnapshot: ../snap
verification:
  commands:
    - { name: same, run: node -e "process.exit(0)" }
    - { name: roles, run: node -e "process.exit(1)" }
  mcpChecks:
    - { name: connect, tool: connect_mod, arguments: { ServerUrl: x }, expect: [{ path: json.Id, equals: starter }] }
    - name: figures
      replayAgentCall: { tool: run_verification, match: [{ path: scriptId, equals: "{script:readOnly}" }] }
      expect: [{ path: json.Passed, equals: true }]
      expectLive: [{ path: json.Script.Result, matches: '11\\.14' }]
`;

const NEW_TASK = OLD_TASK.replace('process.exit(1)', 'require(\'fs\').existsSync(\'mod-manifest.json\') || process.exit(3)')
    .replace("{ path: json.Id, equals: starter }", "{ path: json.Connected, equals: true }")
    .replace("replayAgentCall: { tool: run_verification,", "replayAgentCall: { tool: run_verification, which: any,")
    .replace("matches: '11\\.14'", "matches: '11\\.1'");

async function experiment(prompt = "Ask for growth."): Promise<{ exp: string; trial: string }> {
    const root = await tempDir();
    await mkdir(path.join(root, "snap"));
    await writeFile(path.join(root, "snap", "mod-manifest.json"), JSON.stringify({ scripts: [], skills: [] }));
    await mkdir(path.join(root, "tasks"));
    const taskFile = path.join(root, "tasks", "t.yaml");
    await writeFile(taskFile, NEW_TASK.replace("Ask for growth.", prompt));
    const exp = path.join(root, "exp");
    await mkdir(path.join(exp, "inputs", "tasks"), { recursive: true });
    await writeFile(path.join(exp, "inputs", "tasks", "t.yaml"), OLD_TASK);
    const trial = path.join(exp, "v", "t", "trial-1");
    await mkdir(path.join(trial, "final-files"), { recursive: true });
    await writeFile(path.join(trial, "final-files", "mod-manifest.json"), JSON.stringify({ scripts: [{ id: "growth", readOnly: true }] }));
    await writeFile(
        path.join(trial, "run.json"),
        JSON.stringify({ taskId: "t", taskFile, trial: 1, variant: { name: "v" }, spotfire: { mode: "live", tables: {} }, infraErrors: [] })
    );
    await writeFile(path.join(trial, "roles.json"), JSON.stringify(ROLES));
    const good = JSON.stringify({ Passed: true, Script: { Result: { east: 11.1 } } });
    const edge = JSON.stringify({ Passed: true, Script: { Result: { east: null, note: "no prior year" } } });
    await writeFile(
        path.join(trial, "trajectory.json"),
        JSON.stringify(trajectory([call(1, { scriptId: "growth", arguments: { from: 2025 } }, good), call(2, { scriptId: "growth", arguments: { from: 2024 } }, edge)]))
    );
    await writeFile(path.join(trial, "mcp-check-figures.json"), JSON.stringify({ content: [{ type: "text", text: edge }] }));
    await writeFile(
        path.join(trial, "mcp-check-connect.json"),
        JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ Id: "renamed", Connected: true }) }] })
    );
    await writeFile(
        path.join(trial, "report.json"),
        JSON.stringify({
            taskId: "t",
            kind: "targeted",
            targets: [],
            variant: "v",
            trial: 1,
            outcome: "fail",
            metrics: {},
            checks: [
                { tier: 2, id: "tier2.command.same", status: "fail", message: "kept as it was" },
                { tier: 2, id: "tier2.command.roles", status: "fail", message: "exit 1" },
                { tier: 2, id: "tier2.mcp.connect", status: "fail", message: "json.Id" },
                { tier: 2, id: "tier2.mcp.figures", status: "fail", message: "no 11.14" }
            ]
        })
    );
    return { exp, trial };
}

test("regrade grades only the changed checks again, from the recorded results", async () => {
    const { exp, trial } = await experiment();
    const [r] = await regradeExperiment({ experimentDir: exp });
    assert.equal(r!.skipped, undefined);
    assert.deepEqual(
        r!.changed.map((c) => [c.id, c.before, c.after, c.how]),
        [
            ["tier2.command.roles", "fail", "pass", "the command run on the agent's final files"],
            ["tier2.mcp.connect", "fail", "pass", "the saved result"],
            ["tier2.mcp.figures", "fail", "pass", "the agent's own result"]
        ]
    );
    const report = JSON.parse(await readFile(path.join(trial, "report.json"), "utf8"));
    // The unchanged command keeps its failure, so the outcome stays fail.
    assert.equal(report.outcome, "fail");
    assert.equal(report.checks.find((c: { id: string }) => c.id === "tier2.command.same").message, "kept as it was");
    assert.match(report.checks.find((c: { id: string }) => c.id === "tier2.mcp.figures").message, /agent's call #1.*regraded offline/);
    assert.equal(report.regraded.changed.length, 3);
    const original = JSON.parse(await readFile(path.join(trial, ORIGINAL_REPORT), "utf8"));
    assert.equal(original.checks.find((c: { id: string }) => c.id === "tier2.command.roles").status, "fail");
    // Again: from the original report, with the same result.
    const [again] = await regradeExperiment({ experimentDir: exp });
    assert.equal(again!.changed.length, 3);
});

test("regrade runs an unchanged command again when named in --commands", async () => {
    const { exp, trial } = await experiment();
    const [r] = await regradeExperiment({ experimentDir: exp, commands: ["same"] });
    const same = r!.changed.find((c) => c.id === "tier2.command.same")!;
    assert.deepEqual([same.before, same.after], ["fail", "pass"]);
    assert.match(same.how, /--commands/);
    const report = JSON.parse(await readFile(path.join(trial, "report.json"), "utf8"));
    assert.equal(report.outcome, "pass");
});

test("regrade refuses a run whose task prompt changed", async () => {
    const { exp } = await experiment("Ask for something else.");
    const [r] = await regradeExperiment({ experimentDir: exp });
    assert.equal(r!.skipped, "the task's prompt changed");
});
