/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { checkReferenceIsolation, MAX_SAME_INFRA_ERRORS, planRuns, runExperiment, type ExperimentOptions } from "../src/experiment.js";
import { defaultMockSpec, defaultWorkRoot, SUPERSEDED_DIR } from "../src/paths.js";
import type { EvalTask, ExperimentConfig, KnowledgeVariant } from "../src/types.js";
import { tempDir } from "./helpers.js";

const task = (id: string) => ({ id }) as EvalTask;
const variant = (name: string): KnowledgeVariant => ({ name, dir: name });

test("refuses a variant that would copy a judge reference into the workspace", () => {
    const root = path.resolve("/eval");
    const judged = { id: "t", judge: { rubric: [], reference: path.join(root, "tasks", "references", "t") } } as unknown as EvalTask;
    // Only the included paths are applied, so a variant rooted above the references is fine.
    checkReferenceIsolation([judged], [{ name: "snapshot", dir: root, include: [] }]);
    checkReferenceIsolation([judged], [{ name: "docs", dir: root, include: ["variants/x/docs"] }]);
    assert.throws(() => checkReferenceIsolation([judged], [{ name: "all", dir: root }]), /overlaps what variant all applies/);
    assert.throws(
        () => checkReferenceIsolation([judged], [{ name: "tasks", dir: root, include: ["tasks"] }]),
        /could see the reference solution/
    );
});

test("every task, variant and trial runs once, with the variant order rotating", () => {
    const tasks = [task("t1"), task("t2")];
    const variants = [variant("a"), variant("b")];
    const runs = planRuns(tasks, variants, 3);

    assert.equal(runs.length, 12);
    const keys = runs.map((r) => `${r.task.id}/${r.variant.name}/${r.trial}`);
    assert.equal(new Set(keys).size, 12);

    assert.deepEqual(
        runs.slice(0, 4).map((r) => `${r.task.id}:${r.variant.name}`),
        ["t1:a", "t1:b", "t2:b", "t2:a"]
    );
    const firstVariantForT1 = runs.filter((r) => r.task.id === "t1").filter((_, i) => i % 2 === 0).map((r) => r.variant.name);
    assert.deepEqual(firstVariantForT1, ["a", "b", "a"]);
    assert.deepEqual(
        runs.map((r) => r.trial),
        [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]
    );
});

/** An experiment of one control task, two variants and two trials, with the mock agent. */
async function smallExperiment(root: string): Promise<ExperimentConfig> {
    const snapshot = path.join(root, "snapshot");
    await mkdir(snapshot, { recursive: true });
    await writeFile(path.join(snapshot, "package.json"), JSON.stringify({ name: "s", version: "1.0.0", private: true }));
    await writeFile(
        path.join(snapshot, "package-lock.json"),
        JSON.stringify({ name: "s", version: "1.0.0", lockfileVersion: 3, requires: true, packages: { "": { name: "s", version: "1.0.0" } } })
    );
    const taskFile = path.join(root, "t.yaml");
    await writeFile(taskFile, `id: t\nkind: control\nprompt: do it\nstartingRepoSnapshot: snapshot\n`);
    const config: ExperimentConfig = {
        name: "e",
        tasks: [taskFile],
        variants: [
            { name: "v0", dir: path.join(root, "a") },
            { name: "v1", dir: path.join(root, "b") }
        ],
        trials: 2,
        agent: { adapter: "mock", model: "mock", mockSteps: [{ mcp: { tool: "get_current_context" } }] },
        // Nothing listens here, so preparing Spotfire fails at once.
        spotfireUrl: "http://127.0.0.1:1/mcp",
        spotfireMock: null,
        spotfireTools: [],
        proxyPort: 0,
        devServer: null,
        passThroughEnv: [],
        judge: null,
        sourcePath: null,
        sourceSha256: null
    };
    for (const v of config.variants) {
        await mkdir(v.dir, { recursive: true });
    }
    return config;
}

const workRoot = path.join(defaultWorkRoot, `test-exp-${process.pid}`);

function options(root: string, name: string, extra: Partial<ExperimentOptions> = {}): ExperimentOptions {
    return {
        experimentName: name,
        runsDir: path.join(root, "runs"),
        workRoot,
        cacheRoot: path.join(root, "cache"),
        allowManagedSettings: false,
        keepWorkspace: false,
        managedLocations: [],
        ...extra
    };
}

test("an experiment stops once live Spotfire stops answering, or the same infrastructure error repeats", async () => {
    const root = await tempDir();
    try {
        const config = await smallExperiment(root);
        const stopped = await runExperiment(config, options(root, "stopped", { spotfireResponds: async () => false }));
        assert.equal(stopped.runs.length, 1);
        assert.equal(stopped.runs[0]!.outcome, "infra-error");
        assert.match(stopped.stopped!, /stopped answering after run 1 of 4.*modal dialog.*--experiment stopped --resume/);

        // Spotfire answers the check, but every run fails to prepare it in the same way.
        const repeated = await runExperiment(config, options(root, "repeated", { spotfireResponds: async () => true }));
        assert.equal(repeated.runs.length, MAX_SAME_INFRA_ERRORS);
        assert.match(repeated.stopped!, /3 runs in a row ended in the same infrastructure error: cannot reach Spotfire at .*token\. Fix it/);
    } finally {
        await rm(workRoot, { recursive: true, force: true });
        await rm(root, { recursive: true, force: true });
    }
});

test("--resume keeps the runs that reached grading and runs the others again, moving the old ones aside", async () => {
    const root = await tempDir();
    try {
        const config = await smallExperiment(root);
        const first = await runExperiment(config, options(root, "e1", { spotfireResponds: async () => true }));
        assert.equal(first.runs.length, 3);

        // Spotfire is back (here: the mock), so the rest can run.
        const mocked: ExperimentConfig = { ...config, spotfireMock: defaultMockSpec };
        const kept: string[] = [];
        // afterRun is awaited after each run, before the next starts (the CLI judges each run there).
        const events: string[] = [];
        const resumed = await runExperiment(
            mocked,
            options(root, "e1", {
                resume: true,
                onRunKept: (r) => kept.push(`${r.variant.name}/${r.trial}`),
                onRunFinished: (r) => events.push(`finished ${r.meta.variant.name}/${r.meta.trial}`),
                afterRun: async (r) => {
                    await new Promise((resolve) => setTimeout(resolve, 5));
                    events.push(`after ${r.meta.variant.name}/${r.meta.trial}`);
                }
            })
        );
        assert.equal(kept.length, 0);
        assert.deepEqual(
            events,
            resumed.runs.flatMap((r) => [`finished ${r.variant}/${r.trial}`, `after ${r.variant}/${r.trial}`])
        );
        assert.deepEqual(
            resumed.runs.map((r) => r.outcome),
            ["pass", "pass", "pass", "pass"]
        );
        assert.equal(resumed.stopped, undefined);
        const superseded = [
            ...(await readdir(path.join(root, "runs", "e1", SUPERSEDED_DIR, "v0", "t"))),
            ...(await readdir(path.join(root, "runs", "e1", SUPERSEDED_DIR, "v1", "t")))
        ];
        assert.equal(superseded.length, 3, superseded.join(", "));

        const again = await runExperiment(mocked, options(root, "e1", { resume: true, onRunKept: (r) => kept.push(`${r.variant.name}/${r.trial}`) }));
        assert.equal(kept.length, 4);
        assert.deepEqual(
            again.runs.map((r) => r.runDir),
            resumed.runs.map((r) => r.runDir)
        );
    } finally {
        await rm(workRoot, { recursive: true, force: true });
        await rm(root, { recursive: true, force: true });
    }
});
