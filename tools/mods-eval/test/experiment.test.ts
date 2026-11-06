/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { checkReferenceIsolation, planRuns, runExperiment } from "../src/experiment.js";
import { defaultWorkRoot } from "../src/paths.js";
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

test("an experiment stops once live Spotfire stops answering, instead of failing every remaining run", async () => {
    const root = await tempDir();
    const snapshot = path.join(root, "snapshot");
    await mkdir(snapshot, { recursive: true });
    await writeFile(path.join(snapshot, "package.json"), JSON.stringify({ name: "s", version: "1.0.0", private: true }));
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
        agent: { adapter: "mock", model: "mock", mockSteps: [] },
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
    const workRoot = path.join(defaultWorkRoot, `test-exp-${process.pid}`);
    const run = (responds: boolean, name: string) =>
        runExperiment(config, {
            experimentName: name,
            runsDir: path.join(root, "runs"),
            workRoot,
            cacheRoot: path.join(root, "cache"),
            allowManagedSettings: false,
            keepWorkspace: false,
            managedLocations: [],
            spotfireResponds: async () => responds
        });
    try {
        const stopped = await run(false, "stopped");
        assert.equal(stopped.runs.length, 1);
        assert.equal(stopped.runs[0]!.outcome, "infra-error");
        assert.match(stopped.stopped!, /stopped answering after run 1 of 4.*modal dialog/);

        const continued = await run(true, "continued");
        assert.equal(continued.runs.length, 4);
        assert.equal(continued.stopped, undefined);
    } finally {
        await rm(workRoot, { recursive: true, force: true });
        await rm(root, { recursive: true, force: true });
    }
});
