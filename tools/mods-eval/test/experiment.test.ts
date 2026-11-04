/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { planRuns } from "../src/experiment.js";
import type { EvalTask, KnowledgeVariant } from "../src/types.js";

const task = (id: string) => ({ id }) as EvalTask;
const variant = (name: string): KnowledgeVariant => ({ name, dir: name });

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
