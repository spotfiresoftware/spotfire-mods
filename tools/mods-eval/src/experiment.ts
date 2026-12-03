/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { exists, isInside } from "./fsUtil.js";
import { loadMockSpec } from "./mockSpotfire.js";
import { loadTask } from "./parser.js";
import { SUPERSEDED_DIR } from "./paths.js";
import { runEval, type RunEvalOptions, type RunOutcome } from "./runner.js";
import { SpotfireCli } from "./spotfireCli.js";
import { spotfireResponds } from "./spotfireLive.js";
import type { EvalTask, ExperimentConfig, KnowledgeVariant, Outcome } from "./types.js";

export interface PlannedRun {
    trial: number;
    task: EvalTask;
    variant: KnowledgeVariant;
}

/**
 * Trial-major order; within a task the variant order rotates, so slow drift (Spotfire state, service load)
 * does not always favor the same variant.
 */
export function planRuns(tasks: EvalTask[], variants: KnowledgeVariant[], trials: number): PlannedRun[] {
    const runs: PlannedRun[] = [];
    for (let trial = 1; trial <= trials; trial++) {
        tasks.forEach((task, taskIndex) => {
            for (let i = 0; i < variants.length; i++) {
                const variant = variants[(i + trial - 1 + taskIndex) % variants.length]!;
                runs.push({ trial, task, variant });
            }
        });
    }
    return runs;
}

export interface ExperimentOptions
    extends Omit<
        RunEvalOptions,
        | "experiment"
        | "trial"
        | "variant"
        | "agent"
        | "spotfireUrl"
        | "spotfireMock"
        | "spotfireFixtureDir"
        | "spotfireTools"
        | "proxyPort"
        | "devServer"
        | "spotfireServer"
        | "user"
        | "judge"
        | "passThroughEnv"
    > {
    experimentName: string;
    onRunFinished?: (run: RunOutcome, index: number, total: number) => void;
    /** Awaited after each run (and onRunFinished) before the next starts, e.g. to judge it while the login is valid. */
    afterRun?: (run: RunOutcome) => Promise<void>;
    /** Keep the runs of an existing experiment that reached grading, and run the others again. */
    resume?: boolean;
    /** Called for a run kept with --resume. */
    onRunKept?: (run: PlannedRun, outcome: Outcome, index: number, total: number) => void;
    /** Checks that live Spotfire still answers; replaceable in tests. */
    spotfireResponds?: () => Promise<boolean>;
}

export interface ExperimentSummary {
    experiment: string;
    experimentDir: string;
    runs: { taskId: string; variant: string; trial: number; outcome: Outcome; runDir: string }[];
    /** Why the experiment stopped before its last run, e.g. Spotfire stopped answering. */
    stopped?: string;
}

/** Refuses to run when a variant would copy a task's reference solution into the workspace. */
export function checkReferenceIsolation(tasks: EvalTask[], variants: KnowledgeVariant[]): void {
    for (const task of tasks) {
        const reference = task.judge?.reference;
        if (!reference) {
            continue;
        }
        for (const variant of variants) {
            const applied = variant.include ? variant.include.map((p) => path.join(variant.dir, p)) : [variant.dir];
            if (applied.some((p) => isInside(reference, p) || isInside(p, reference))) {
                throw new Error(
                    `task ${task.id}: its judge reference ${reference} overlaps what variant ${variant.name} ` +
                        `applies from ${variant.dir}, so the agent could see the reference solution`
                );
            }
        }
    }
}

export async function runExperiment(config: ExperimentConfig, opts: ExperimentOptions): Promise<ExperimentSummary> {
    const tasks: EvalTask[] = [];
    for (const file of config.tasks) {
        tasks.push(await loadTask(file));
    }
    const ids = tasks.map((t) => t.id);
    const duplicate = ids.find((id, i) => ids.indexOf(id) !== i);
    if (duplicate) {
        throw new Error(`task id ${duplicate} is used by more than one task file`);
    }
    checkReferenceIsolation(tasks, config.variants);
    const spotfireMock = config.spotfireMock ? await loadMockSpec(config.spotfireMock) : null;

    const experimentDir = path.join(opts.runsDir, opts.experimentName);
    await mkdir(path.join(experimentDir, "inputs", "tasks"), { recursive: true });
    if (config.sourcePath) {
        await copyFile(config.sourcePath, path.join(experimentDir, "inputs", path.basename(config.sourcePath)));
    }
    if (config.judge) {
        await writeFile(path.join(experimentDir, "inputs", "judge.json"), JSON.stringify(config.judge, null, 2));
    }
    if (spotfireMock) {
        await copyFile(spotfireMock.sourcePath, path.join(experimentDir, "inputs", `mock-${path.basename(spotfireMock.sourcePath)}`));
    }
    if (config.agent.settingsFile) {
        await copyFile(config.agent.settingsFile, path.join(experimentDir, "inputs", path.basename(config.agent.settingsFile)));
    }
    for (const task of tasks) {
        await copyFile(task.sourcePath, path.join(experimentDir, "inputs", "tasks", `${task.id}${path.extname(task.sourcePath)}`));
    }

    const planned = planRuns(tasks, config.variants, config.trials);
    const respond = opts.spotfireResponds ?? (() => spotfireResponds(opts.spotfireCli ?? new SpotfireCli()));
    const summary: ExperimentSummary = { experiment: opts.experimentName, experimentDir, runs: [] };
    const save = () => writeFile(path.join(experimentDir, "summary.json"), JSON.stringify(summary, null, 2));
    const streak: { message: string | null; count: number } = { message: null, count: 0 };
    for (const [i, run] of planned.entries()) {
        const runDir = path.join(experimentDir, run.variant.name, run.task.id, `trial-${run.trial}`);
        if (opts.resume) {
            const kept = await keptOutcome(runDir);
            if (kept) {
                summary.runs.push({ taskId: run.task.id, variant: run.variant.name, trial: run.trial, outcome: kept, runDir });
                await save();
                opts.onRunKept?.(run, kept, i, planned.length);
                continue;
            }
            if (await exists(runDir)) {
                await moveAside(experimentDir, runDir);
            }
        }
        const outcome = await runEval(run.task, {
            ...opts,
            experiment: opts.experimentName,
            trial: run.trial,
            variant: run.variant,
            agent: { ...config.agent, ...(run.variant.agent ?? {}) },
            spotfireUrl: config.spotfireUrl,
            spotfireMock,
            spotfireFixtureDir: config.spotfireFixtureDir ?? null,
            spotfireTools: config.spotfireTools,
            proxyPort: config.proxyPort,
            devServer: config.devServer,
            ...(config.spotfireServer ? { spotfireServer: config.spotfireServer } : {}),
            ...(config.user ? { user: config.user } : {}),
            judge: config.judge,
            passThroughEnv: config.passThroughEnv,
            keepMods: config.keepMods ?? opts.keepMods ?? "passing"
        });
        summary.runs.push({
            taskId: run.task.id,
            variant: run.variant.name,
            trial: run.trial,
            outcome: outcome.report.outcome,
            runDir: outcome.runDir
        });
        await save();
        opts.onRunFinished?.(outcome, i, planned.length);
        await opts.afterRun?.(outcome);
        if (i === planned.length - 1) {
            break;
        }
        const resume = `Fix it, then run the rest with --experiment ${opts.experimentName} --resume.`;
        const suspect = outcome.report.outcome === "infra-error" || outcome.meta.isolation === "failed";
        if (!spotfireMock && suspect && !(await respond())) {
            summary.stopped =
                `Spotfire stopped answering after run ${i + 1} of ${planned.length} ` +
                `(${run.task.id}, ${run.variant.name}, trial ${run.trial}). Look for a dialog in Spotfire: a modal dialog, ` +
                `such as a failed debug assertion, blocks every tool call. ${resume}`;
            await save();
            break;
        }
        // The same setup error run after run, e.g. expired model credentials, does not go away by itself.
        const message = outcome.report.outcome === "infra-error" ? (outcome.meta.infraErrors[0] ?? "").slice(0, 200) : null;
        streak.count = message !== null && message === streak.message ? streak.count + 1 : message === null ? 0 : 1;
        streak.message = message;
        if (streak.message !== null && streak.count >= MAX_SAME_INFRA_ERRORS) {
            summary.stopped =
                `${streak.count} runs in a row ended in the same infrastructure error: ` +
                `${streak.message.replace(/\.+$/, "")}. ${resume}`;
            await save();
            break;
        }
    }
    return summary;
}

/** Runs in a row that end in the same infrastructure error before the experiment stops. */
export const MAX_SAME_INFRA_ERRORS = 3;

/** With --resume: the outcome of a run that finished and reached grading, which is kept; null to run it again. */
async function keptOutcome(runDir: string): Promise<Outcome | null> {
    const file = path.join(runDir, "report.json");
    if (!(await exists(file))) {
        return null;
    }
    const outcome = (JSON.parse(await readFile(file, "utf8")) as { outcome: Outcome }).outcome;
    return outcome === "infra-error" || outcome === "config-error" ? null : outcome;
}

/** Moves a run that is run again out of the variant folders, so reports and the judge never read it. */
async function moveAside(experimentDir: string, runDir: string): Promise<void> {
    const relative = path.relative(experimentDir, runDir);
    const target = path.join(experimentDir, SUPERSEDED_DIR, `${relative}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    await mkdir(path.dirname(target), { recursive: true });
    await rename(runDir, target);
}
