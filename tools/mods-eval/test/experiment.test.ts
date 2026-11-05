/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { checkReferenceIsolation, planRuns } from "../src/experiment.js";
import type { EvalTask, KnowledgeVariant } from "../src/types.js";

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
