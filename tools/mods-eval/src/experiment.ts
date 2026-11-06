/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { isInside } from "./fsUtil.js";
import { loadMockSpec } from "./mockSpotfire.js";
import { loadTask } from "./parser.js";
import { runEval, type RunEvalOptions, type RunOutcome } from "./runner.js";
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
        | "spotfireTools"
        | "proxyPort"
        | "devServer"
        | "passThroughEnv"
    > {
    experimentName: string;
    onRunFinished?: (run: RunOutcome, index: number, total: number) => void;
    /** Checks that live Spotfire still answers; replaceable in tests. */
    spotfireResponds?: (url: string, token: string | undefined) => Promise<boolean>;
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
    const respond = opts.spotfireResponds ?? spotfireResponds;
    const summary: ExperimentSummary = { experiment: opts.experimentName, experimentDir, runs: [] };
    for (const [i, run] of planned.entries()) {
        const outcome = await runEval(run.task, {
            ...opts,
            experiment: opts.experimentName,
            trial: run.trial,
            variant: run.variant,
            agent: config.agent,
            spotfireUrl: config.spotfireUrl,
            spotfireMock,
            spotfireTools: config.spotfireTools,
            proxyPort: config.proxyPort,
            devServer: config.devServer,
            passThroughEnv: config.passThroughEnv
        });
        summary.runs.push({
            taskId: run.task.id,
            variant: run.variant.name,
            trial: run.trial,
            outcome: outcome.report.outcome,
            runDir: outcome.runDir
        });
        await writeFile(path.join(experimentDir, "summary.json"), JSON.stringify(summary, null, 2));
        opts.onRunFinished?.(outcome, i, planned.length);
        const suspect = outcome.report.outcome === "infra-error" || outcome.meta.isolation === "failed";
        if (!spotfireMock && suspect && i < planned.length - 1 && !(await respond(config.spotfireUrl, opts.spotfireToken))) {
            summary.stopped =
                `Spotfire at ${config.spotfireUrl} stopped answering after run ${i + 1} of ${planned.length} ` +
                `(${run.task.id}, ${run.variant.name}, trial ${run.trial}). Look for a dialog in Spotfire: a modal dialog, ` +
                `such as a failed debug assertion, blocks every MCP request. Restart Spotfire and run the rest again.`;
            await writeFile(path.join(experimentDir, "summary.json"), JSON.stringify(summary, null, 2));
            break;
        }
    }
    return summary;
}
