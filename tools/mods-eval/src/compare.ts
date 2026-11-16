/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { exists } from "./fsUtil.js";
import type { Judgment } from "./judge.js";
import type { EvalReport, RunMetadata, RunMetrics, TaskKind } from "./types.js";

export interface LoadedRun {
    meta: RunMetadata;
    report: EvalReport;
    /** From `judge.json`; null when the run was not judged. */
    judgment?: Judgment | null;
}

export interface VariantStats {
    /** Trials that passed Tiers 1–2 and, for a judged task, the judge. */
    passes: number;
    trials: number;
    outcomes: Record<string, number>;
    medians: Partial<Record<MetricName, number | null>>;
    /** Trials that read at least one of the task's targets; null when reads are unknown. */
    trialsReadingTargets: number | null;
    /** Trials that passed Tiers 1–2 (the run's own outcome). */
    tierPasses: number;
    /** Null when the task was not judged. */
    judge: { passes: number; judged: number; criteria: Record<string, { passes: number; judged: number; critical: boolean }> } | null;
}

export interface TaskComparison {
    taskId: string;
    kind: TaskKind;
    targets: string[];
    baseline: VariantStats;
    candidate: VariantStats;
    delta: "better" | "worse" | "unchanged";
}

export interface Comparison {
    experimentDir: string;
    baseline: string;
    candidate: string;
    refused: boolean;
    problems: string[];
    warnings: string[];
    changedKnowledgeFiles: string[];
    /** Share of candidate trials that read at least one changed knowledge file; null when reads are unknown. */
    candidateReadChangedShare: number | null;
    tasks: TaskComparison[];
    totals: Record<TaskKind, { better: number; worse: number; unchanged: number }>;
}

const METRICS = [
    "durationMs",
    "totalTokens",
    "turns",
    "mcpCalls",
    "failedMcpCalls",
    "buildAttempts",
    "knowledgeTokensRead",
    "apiNameErrors"
] as const;
type MetricName = (typeof METRICS)[number];

export async function loadRuns(experimentDir: string, variant: string): Promise<LoadedRun[]> {
    const runs: LoadedRun[] = [];
    const variantDir = path.join(experimentDir, variant);
    if (!(await exists(variantDir))) {
        return runs;
    }
    for (const task of await readdir(variantDir)) {
        const taskDir = path.join(variantDir, task);
        for (const trial of await readdir(taskDir)) {
            const dir = path.join(taskDir, trial);
            if (!(await exists(path.join(dir, "report.json")))) {
                continue;
            }
            const judgeFile = path.join(dir, "judge.json");
            runs.push({
                meta: JSON.parse(await readFile(path.join(dir, "run.json"), "utf8")),
                report: JSON.parse(await readFile(path.join(dir, "report.json"), "utf8")),
                judgment: (await exists(judgeFile)) ? JSON.parse(await readFile(judgeFile, "utf8")) : null
            });
        }
    }
    return runs;
}

export function compareRuns(
    baselineRuns: LoadedRun[],
    candidateRuns: LoadedRun[],
    opts: { experimentDir: string; baseline: string; candidate: string; force: boolean }
): Comparison {
    const all = [...baselineRuns, ...candidateRuns];
    const problems: string[] = [];
    const warnings: string[] = [];
    if (baselineRuns.length === 0 || candidateRuns.length === 0) {
        problems.push(`no runs found for ${baselineRuns.length === 0 ? opts.baseline : opts.candidate}`);
    }

    const distinct = (label: string, value: (r: LoadedRun) => string) => {
        const values = new Set(all.map(value));
        if (values.size > 1) {
            problems.push(`runs differ in ${label}: ${[...values].join(" | ")}`);
        }
    };
    distinct("harness build", (r) => `${r.meta.harness.version}@${r.meta.harness.gitCommit}/${r.meta.harness.sourceHash}`);
    // A model or effort set per variant is part of what is compared; within each variant it must not vary.
    const modelPerVariant = all.some((r) => r.meta.variant.agent?.model || r.meta.variant.agent?.reasoningEffort);
    distinct("agent", (r) => {
        const a = r.meta.agent;
        const model = modelPerVariant ? "(model per variant)" : a.model;
        return `${a.adapter} ${model} ${a.cliVersion} settings:${a.settingsSha256 ?? "none"}`;
    });
    for (const variant of new Set(all.map((r) => r.meta.variant.name))) {
        const models = new Set(
            all.filter((r) => r.meta.variant.name === variant).map((r) => `${r.meta.agent.model} ${r.meta.agent.reasoningEffort ?? ""}`)
        );
        if (models.size > 1) {
            problems.push(`runs of ${variant} differ in model or effort: ${[...models].join(" | ")}`);
        }
    }
    const models = new Set(all.map((r) => r.meta.agent.model));
    if (models.size > 1) {
        warnings.push(`the variants use different models (${[...models].join(", ")}): differences include the model`);
    }
    distinct("managed settings", (r) => String(r.meta.managed?.aggregate ?? "none"));
    distinct("Spotfire server", (r) =>
        r.meta.spotfire?.mode === "mock"
            ? `mock ${r.meta.spotfire.specSha256}`
            : `live${r.meta.spotfire?.serverVersion ? ` ${r.meta.spotfire.serverVersion}` : ""}` +
              (r.meta.spotfire?.fixtureSha256 ? ` fixture ${r.meta.spotfire.fixtureSha256.slice(0, 12)}` : "")
    );
    distinct("agent's Spotfire tools", (r) => (r.meta.spotfire?.agentTools ?? ["all"]).join(","));
    for (const taskId of new Set(all.map((r) => r.meta.taskId))) {
        const runs = all.filter((r) => r.meta.taskId === taskId);
        if (new Set(runs.map((r) => r.meta.taskSha256)).size > 1) {
            problems.push(`task ${taskId} changed between runs`);
        }
        if (new Set(runs.map((r) => r.meta.snapshotSha256)).size > 1) {
            problems.push(`task ${taskId} started from different snapshots (npm run snapshot was run in between)`);
        }
    }
    const ungraded = all.filter((r) => !gradedRun(r));
    if (ungraded.length > 0) {
        const byOutcome = Object.entries(
            ungraded.reduce<Record<string, number>>((n, r) => ({ ...n, [r.report.outcome]: (n[r.report.outcome] ?? 0) + 1 }), {})
        )
            .map(([o, n]) => `${n} ${o}`)
            .join(", ");
        problems.push(
            `${ungraded.length} run(s) never reached grading (${byOutcome}) and are left out of the pass rates; ` +
                `rerun them with mods-eval run --resume`
        );
    }
    const unverified = all.filter((r) => gradedRun(r) && r.meta.isolation !== "verified");
    if (unverified.length > 0) {
        problems.push(`${unverified.length} run(s) without verified isolation`);
    }
    for (const taskId of new Set(all.map((r) => r.meta.taskId))) {
        const runs = all.filter((r) => r.meta.taskId === taskId);
        const errors = runs.filter((r) => r.judgment?.outcome === "error").length;
        if (errors > 0) {
            problems.push(`task ${taskId}: the judge failed on ${errors} run(s); run mods-eval judge again`);
        }
        const judged = runs.filter((r) => isJudged(r));
        if (judged.length === 0) {
            continue;
        }
        const keys = new Set(judged.map((r) => judgeKey(r.judgment!)));
        if (keys.size > 1) {
            problems.push(`task ${taskId} was judged with different models, rubrics, references or judge versions`);
        }
        const missing = runs.filter((r) => gradedRun(r) && !r.judgment).length;
        if (missing > 0) {
            problems.push(`task ${taskId}: ${missing} run(s) not judged; run mods-eval judge`);
        }
    }

    const changed = changedKnowledgeFiles(baselineRuns, candidateRuns, warnings);
    let readShare: number | null = null;
    const candidateReads = candidateRuns.filter(gradedRun).map((r) => r.report.metrics.knowledgeFilesRead);
    if (candidateReads.length > 0 && candidateReads.every((x) => x !== null)) {
        const reading = candidateReads.filter((reads) => reads!.some((f) => changed.includes(f))).length;
        readShare = reading / candidateReads.length;
        if (changed.length > 0 && reading === 0) {
            warnings.push(
                "no candidate trial read a changed knowledge file: the comparison says nothing about the change"
            );
        }
    } else if (candidateReads.length > 0) {
        warnings.push("file reads are unknown for some candidate runs; cannot tell whether the change was read");
    }

    const tasks: TaskComparison[] = [];
    const totals: Comparison["totals"] = {
        targeted: { better: 0, worse: 0, unchanged: 0 },
        control: { better: 0, worse: 0, unchanged: 0 }
    };
    for (const taskId of [...new Set(all.map((r) => r.meta.taskId))].sort()) {
        const b = baselineRuns.filter((r) => r.meta.taskId === taskId && gradedRun(r));
        const c = candidateRuns.filter((r) => r.meta.taskId === taskId && gradedRun(r));
        const sample = (c[0] ?? b[0] ?? all.find((r) => r.meta.taskId === taskId)!).report;
        const baseline = stats(b, sample.targets);
        const candidate = stats(c, sample.targets);
        const rate = (s: VariantStats) => (s.trials === 0 ? 0 : s.passes / s.trials);
        const delta =
            b.length === 0 || c.length === 0 || rate(candidate) === rate(baseline)
                ? "unchanged"
                : rate(candidate) > rate(baseline)
                  ? "better"
                  : "worse";
        totals[sample.kind][delta]++;
        tasks.push({ taskId, kind: sample.kind, targets: sample.targets, baseline, candidate, delta });
    }

    return {
        experimentDir: opts.experimentDir,
        baseline: opts.baseline,
        candidate: opts.candidate,
        refused: problems.length > 0 && !opts.force,
        problems,
        warnings,
        changedKnowledgeFiles: changed,
        candidateReadChangedShare: readShare,
        tasks,
        totals
    };
}

function changedKnowledgeFiles(baseline: LoadedRun[], candidate: LoadedRun[], warnings: string[]): string[] {
    const fingerprintOf = (runs: LoadedRun[], label: string) => {
        const aggregates = new Set(runs.map((r) => r.meta.fingerprint?.aggregate));
        if (aggregates.size > 1) {
            warnings.push(`${label} runs saw different knowledge files; using the first run's`);
        }
        return runs[0]?.meta.fingerprint?.files ?? {};
    };
    const b = fingerprintOf(baseline, "baseline");
    const c = fingerprintOf(candidate, "candidate");
    const changed = [...new Set([...Object.keys(b), ...Object.keys(c)])].filter((f) => b[f] !== c[f]).sort();
    if (baseline.length > 0 && candidate.length > 0 && changed.length === 0) {
        warnings.push("the variants have identical knowledge files");
    }
    return changed;
}

function stats(runs: LoadedRun[], targets: string[]): VariantStats {
    const outcomes: Record<string, number> = {};
    for (const r of runs) {
        outcomes[r.report.outcome] = (outcomes[r.report.outcome] ?? 0) + 1;
    }
    const medians: VariantStats["medians"] = {};
    for (const m of METRICS) {
        medians[m] = median(runs.map((r) => r.report.metrics[m as keyof RunMetrics] as number | null));
    }
    const targetFiles = targets.map((t) => t.split("#")[0]!);
    const reads = runs.map((r) => r.report.metrics.knowledgeFilesRead);
    const tierPasses = outcomes["pass"] ?? 0;
    let judge: VariantStats["judge"] = null;
    let passes = tierPasses;
    if (runs.some(isJudged)) {
        const judged = runs.filter(isJudged);
        const criteria: NonNullable<VariantStats["judge"]>["criteria"] = {};
        for (const r of judged) {
            for (const c of r.judgment!.criteria) {
                const s = (criteria[c.id] ??= { passes: 0, judged: 0, critical: c.critical });
                s.judged++;
                s.passes += c.verdict === "pass" ? 1 : 0;
            }
        }
        judge = { passes: judged.filter((r) => r.judgment!.outcome === "pass").length, judged: judged.length, criteria };
        passes = runs.filter((r) => r.report.outcome === "pass" && r.judgment?.outcome === "pass").length;
    }
    return {
        passes,
        trials: runs.length,
        outcomes,
        medians,
        trialsReadingTargets:
            targetFiles.length === 0 || reads.some((x) => x === null)
                ? null
                : reads.filter((x) => x!.some((f) => targetFiles.includes(f))).length,
        tierPasses,
        judge
    };
}

function isJudged(r: LoadedRun): boolean {
    return r.judgment?.outcome === "pass" || r.judgment?.outcome === "fail";
}

/** Runs that reached grading; the others cannot be judged. */
function gradedRun(r: LoadedRun): boolean {
    return r.report.outcome !== "infra-error" && r.report.outcome !== "config-error";
}

function judgeKey(j: Judgment): string {
    return JSON.stringify([j.judgeVersion, j.model, j.votes, j.key]);
}

/** How much knowledge the agent read and how often it used a name that does not exist (medians); null when unknown. */
function knowledgeDetail(b: VariantStats, c: VariantStats): string | null {
    const read = [b.medians.knowledgeTokensRead, c.medians.knowledgeTokensRead];
    const errors = [b.medians.apiNameErrors, c.medians.apiNameErrors];
    if ([...read, ...errors].every((v) => v === null || v === undefined)) {
        return null;
    }
    const n = (v: number | null | undefined) => (v === null || v === undefined ? "-" : String(Math.round(v)));
    return `knowledge read ${n(read[0])} -> ${n(read[1])} tokens; API name errors ${n(errors[0])} -> ${n(errors[1])}`;
}

/** The parts of a judged task's pass rate: Tiers 1–2, the judge, and each criterion (* critical). */
function judgeDetail(b: VariantStats, c: VariantStats): string {
    const frac = (n: number | undefined, d: number | undefined) => (d === undefined ? "-" : `${n}/${d}`);
    const ids = [...new Set([...Object.keys(b.judge?.criteria ?? {}), ...Object.keys(c.judge?.criteria ?? {})])];
    const criteria = ids.map((id) => {
        const bc = b.judge?.criteria[id];
        const cc = c.judge?.criteria[id];
        return `${id}${(bc ?? cc)!.critical ? "*" : ""} ${frac(bc?.passes, bc?.judged)} -> ${frac(cc?.passes, cc?.judged)}`;
    });
    return (
        `tiers 1-2 ${b.tierPasses}/${b.trials} -> ${c.tierPasses}/${c.trials}; ` +
        `judge ${frac(b.judge?.passes, b.judge?.judged)} -> ${frac(c.judge?.passes, c.judge?.judged)}; ` +
        criteria.join(", ")
    );
}

function median(values: (number | null)[]): number | null {
    const v = values.filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
    if (v.length === 0) {
        return null;
    }
    const mid = Math.floor(v.length / 2);
    return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

export async function compareExperiment(opts: {
    experimentDir: string;
    baseline: string;
    candidate: string;
    force: boolean;
}): Promise<Comparison> {
    const comparison = compareRuns(
        await loadRuns(opts.experimentDir, opts.baseline),
        await loadRuns(opts.experimentDir, opts.candidate),
        opts
    );
    if (!comparison.refused) {
        await writeFile(
            path.join(opts.experimentDir, `compare-${opts.baseline}-vs-${opts.candidate}.json`),
            JSON.stringify(comparison, null, 2)
        );
    }
    return comparison;
}

export function formatComparison(c: Comparison): string {
    const lines: string[] = [];
    if (c.problems.length > 0) {
        lines.push(c.refused ? "Refused to compare:" : "Compared despite (--force):");
        lines.push(...c.problems.map((p) => `  - ${p}`));
        if (c.refused) {
            return lines.join("\n");
        }
    }
    const fmt = (s: VariantStats) =>
        `${s.passes}/${s.trials}` + (s.trialsReadingTargets === null ? "" : ` (read ${s.trialsReadingTargets})`);
    for (const kind of ["targeted", "control"] as const) {
        const rows = c.tasks.filter((t) => t.kind === kind);
        if (rows.length === 0) {
            continue;
        }
        lines.push("", `${kind} tasks (${c.baseline} -> ${c.candidate})`);
        const width = Math.max(...rows.map((r) => r.taskId.length), 4);
        lines.push(`  ${"task".padEnd(width)}  ${c.baseline.padEnd(14)}  ${c.candidate.padEnd(14)}  delta     tokens (median)`);
        for (const t of rows) {
            const tokens = `${t.baseline.medians.totalTokens ?? "-"} -> ${t.candidate.medians.totalTokens ?? "-"}`;
            lines.push(
                `  ${t.taskId.padEnd(width)}  ${fmt(t.baseline).padEnd(14)}  ${fmt(t.candidate).padEnd(14)}  ${t.delta.padEnd(9)} ${tokens}`
            );
            if (t.baseline.judge || t.candidate.judge) {
                lines.push(`  ${"".padEnd(width)}    ${judgeDetail(t.baseline, t.candidate)}`);
            }
            const knowledge = knowledgeDetail(t.baseline, t.candidate);
            if (knowledge) {
                lines.push(`  ${"".padEnd(width)}    ${knowledge}`);
            }
        }
        const tot = c.totals[kind];
        lines.push(`  better ${tot.better}, worse ${tot.worse}, unchanged ${tot.unchanged}`);
    }
    lines.push("", `changed knowledge files: ${c.changedKnowledgeFiles.length}`);
    if (c.candidateReadChangedShare !== null) {
        lines.push(`candidate trials that read a changed file: ${Math.round(c.candidateReadChangedShare * 100)}%`);
    }
    lines.push(...c.warnings.map((w) => `warning: ${w}`));
    return lines.join("\n");
}
