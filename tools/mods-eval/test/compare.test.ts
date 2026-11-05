/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRuns, formatComparison, type LoadedRun } from "../src/compare.js";
import type { Judgment } from "../src/judge.js";
import type { Outcome, TaskKind } from "../src/types.js";

interface Spec {
    task: string;
    kind?: TaskKind;
    variant: string;
    trial: number;
    outcome: Outcome;
    reads?: string[] | null;
    files?: Record<string, string>;
    taskSha?: string;
    isolation?: "verified" | "unverified";
    mockSha?: string;
    snapshotSha?: string;
}

function run(s: Spec): LoadedRun {
    return {
        meta: {
            experiment: "e",
            taskId: s.task,
            taskFile: "",
            taskSha256: s.taskSha ?? `sha-${s.task}`,
            snapshotSha256: s.snapshotSha ?? "snap",
            variant: { name: s.variant, dir: "" },
            trial: s.trial,
            harness: { version: "0.1.0", gitCommit: "abc", sourceHash: "h" },
            agent: { adapter: "claude-code", model: "m", cliVersion: "1", settingsSha256: null },
            spotfire: s.mockSha ? { mode: "mock", specFile: "m.yaml", specSha256: s.mockSha } : { mode: "live", url: "u" },
            fingerprint: { files: s.files ?? { "docs/a.md": s.variant === "base" ? "1" : "2", "AGENTS.md": "x" }, aggregate: s.variant },
            managed: null,
            nodeModulesCacheKey: null,
            envVarNames: [],
            argv: [],
            isolation: s.isolation ?? "verified",
            isolationChecks: [],
            startedAt: "",
            finishedAt: "",
            workspaceDir: "",
            leftoverProcesses: [],
            infraErrors: []
        },
        report: {
            taskId: s.task,
            kind: s.kind ?? "targeted",
            targets: ["docs/a.md#section"],
            variant: s.variant,
            trial: s.trial,
            outcome: s.outcome,
            checks: [],
            metrics: {
                durationMs: 100 * s.trial,
                inputTokens: null,
                outputTokens: null,
                totalTokens: 1000 * s.trial,
                costUsd: null,
                aiUnits: null,
                turns: null,
                mcpCalls: 1,
                failedMcpCalls: 0,
                toolCalls: {},
                buildAttempts: 1,
                knowledgeFilesRead: s.reads === undefined ? ["docs/a.md"] : s.reads
            }
        }
    };
}

const opts = { experimentDir: "x", baseline: "base", candidate: "cand", force: false };

function fixture(overrides: (s: Spec) => Spec = (s) => s): { base: LoadedRun[]; cand: LoadedRun[] } {
    const specs: Spec[] = [];
    for (const trial of [1, 2, 3]) {
        specs.push({ task: "t1", variant: "base", trial, outcome: trial === 1 ? "pass" : "fail" });
        specs.push({ task: "t1", variant: "cand", trial, outcome: "pass" });
        specs.push({ task: "c1", kind: "control", variant: "base", trial, outcome: "pass", reads: [] });
        specs.push({ task: "c1", kind: "control", variant: "cand", trial, outcome: "pass", reads: [] });
    }
    const runs = specs.map(overrides).map(run);
    return { base: runs.filter((r) => r.meta.variant.name === "base"), cand: runs.filter((r) => r.meta.variant.name === "cand") };
}

test("paired per-task deltas, targeted and control reported separately", () => {
    const { base, cand } = fixture();
    const c = compareRuns(base, cand, opts);
    assert.equal(c.refused, false);
    const t1 = c.tasks.find((t) => t.taskId === "t1")!;
    assert.equal(t1.baseline.passes, 1);
    assert.equal(t1.candidate.passes, 3);
    assert.equal(t1.delta, "better");
    assert.equal(t1.candidate.trialsReadingTargets, 3);
    assert.equal(t1.baseline.medians.totalTokens, 2000);
    assert.deepEqual(c.totals, {
        targeted: { better: 1, worse: 0, unchanged: 0 },
        control: { better: 0, worse: 0, unchanged: 1 }
    });
    assert.deepEqual(c.changedKnowledgeFiles, ["docs/a.md"]);
    assert.equal(c.candidateReadChangedShare, 0.5);
    assert.match(formatComparison(c), /t1\s+1\/3 \(read 3\)\s+3\/3 \(read 3\)\s+better/);
});

test("warns when no candidate trial read a changed file", () => {
    const { base, cand } = fixture((s) => ({ ...s, reads: [] }));
    const c = compareRuns(base, cand, opts);
    assert.equal(c.candidateReadChangedShare, 0);
    assert.ok(c.warnings.some((w) => w.includes("no candidate trial read a changed knowledge file")));
});

test("refuses when a task changed or isolation is unverified, unless forced", () => {
    const changedTask = fixture((s) => (s.variant === "cand" && s.task === "t1" ? { ...s, taskSha: "other" } : s));
    const refused = compareRuns(changedTask.base, changedTask.cand, opts);
    assert.equal(refused.refused, true);
    assert.ok(refused.problems.some((p) => p.includes("task t1 changed")));
    assert.match(formatComparison(refused), /^Refused to compare/);
    assert.equal(compareRuns(changedTask.base, changedTask.cand, { ...opts, force: true }).refused, false);

    const unverified = fixture((s) => (s.trial === 2 ? { ...s, isolation: "unverified" } : s));
    assert.ok(compareRuns(unverified.base, unverified.cand, opts).problems.some((p) => p.includes("isolation")));

    const rebuilt = fixture((s) => (s.trial === 3 ? { ...s, snapshotSha: "rebuilt" } : s));
    assert.ok(compareRuns(rebuilt.base, rebuilt.cand, opts).problems.some((p) => p.includes("different snapshots")));
});

test("refuses to mix runs against the mock Spotfire with live runs", () => {
    const mixed = fixture((s) => (s.variant === "cand" ? { ...s, mockSha: "abc" } : s));
    const c = compareRuns(mixed.base, mixed.cand, opts);
    assert.equal(c.refused, true);
    assert.ok(c.problems.some((p) => p.includes("Spotfire server") && p.includes("mock abc") && p.includes("live")));
    const allMock = fixture((s) => ({ ...s, mockSha: "abc" }));
    assert.equal(compareRuns(allMock.base, allMock.cand, opts).refused, false);
});

test("warns when the variants have identical knowledge files", () => {
    const { base, cand } = fixture((s) => ({ ...s, files: { "docs/a.md": "same" } }));
    const c = compareRuns(base, cand, opts);
    assert.deepEqual(c.changedKnowledgeFiles, []);
    assert.ok(c.warnings.some((w) => w.includes("identical")));
});

function judged(r: LoadedRun, pass: boolean, overrides: Partial<Judgment> = {}): LoadedRun {
    return {
        ...r,
        judgment: {
            taskId: r.meta.taskId,
            variant: r.meta.variant.name,
            trial: r.meta.trial,
            outcome: pass ? "pass" : "fail",
            message: "",
            judgeVersion: "1",
            model: "judge",
            votes: 1,
            key: { rubricSha256: "r", referenceSha256: "f", systemSha256: "s" },
            criteria: [
                { id: "sorted", critical: true, verdict: pass ? "pass" : "fail", votes: [], split: false, evidence: [] },
                { id: "described", critical: false, verdict: "pass", votes: [], split: false, evidence: [] }
            ],
            modelsUsed: ["judge"],
            costUsd: null,
            judgedAt: "",
            ...overrides
        }
    };
}

test("a judged task passes only when Tiers 1-2 and the judge pass, and shows each part", () => {
    const { base, cand } = fixture();
    // Baseline: tiers pass on trial 1 only, the judge passes trials 1 and 2. Candidate: all pass, judge fails trial 3.
    const b = base.map((r) => (r.meta.taskId === "t1" ? judged(r, r.meta.trial < 3) : r));
    const c = cand.map((r) => (r.meta.taskId === "t1" ? judged(r, r.meta.trial < 3) : r));
    const cmp = compareRuns(b, c, opts);
    assert.equal(cmp.refused, false, cmp.problems.join("; "));
    const t1 = cmp.tasks.find((t) => t.taskId === "t1")!;
    assert.equal(t1.baseline.passes, 1);
    assert.equal(t1.baseline.tierPasses, 1);
    assert.equal(t1.candidate.passes, 2);
    assert.equal(t1.candidate.tierPasses, 3);
    assert.deepEqual(t1.candidate.judge?.criteria.sorted, { passes: 2, judged: 3, critical: true });
    assert.equal(cmp.tasks.find((t) => t.taskId === "c1")!.candidate.judge, null);
    assert.match(formatComparison(cmp), /tiers 1-2 1\/3 -> 3\/3; judge 2\/3 -> 2\/3; sorted\* 2\/3 -> 2\/3, described 3\/3 -> 3\/3/);
});

test("refuses judged runs with different judge keys, judge errors or missing judgments", () => {
    const { base, cand } = fixture();
    const judge = (runs: LoadedRun[], o: (r: LoadedRun) => Partial<Judgment> | null) =>
        runs.map((r) => {
            if (r.meta.taskId !== "t1") {
                return r;
            }
            const overrides = o(r);
            return overrides === null ? r : judged(r, true, overrides);
        });
    const otherModel = compareRuns(judge(base, () => ({})), judge(cand, () => ({ model: "other" })), opts);
    assert.ok(otherModel.problems.some((p) => p.includes("task t1 was judged with different")));

    const errored = compareRuns(judge(base, () => ({})), judge(cand, (r) => (r.meta.trial === 1 ? { outcome: "error" } : {})), opts);
    assert.ok(errored.problems.some((p) => p.includes("the judge failed on 1 run(s)")));

    const missing = compareRuns(judge(base, () => ({})), judge(cand, (r) => (r.meta.trial === 2 ? null : {})), opts);
    assert.ok(missing.problems.some((p) => p.includes("1 run(s) not judged")));
});
