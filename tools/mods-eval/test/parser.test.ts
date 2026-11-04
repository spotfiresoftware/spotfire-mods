/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { loadExperiment, loadTask, ValidationError } from "../src/parser.js";
import { tempDir } from "./helpers.js";

const VALID_TASK = `
id: casting-bar-chart
kind: targeted
targets: [docs/spotfire-api/pitfalls.md#casting]
prompt: Add a script.
startingRepoSnapshot: ../snapshot
expectedTrajectory:
  mustReadFiles: [docs/spotfire-api/pitfalls.md]
  requiredTools:
    - name: run_verification
      minCalls: 1
      argsMatch:
        - { path: scriptId, equals: color-bars }
  ordering:
    - { before: describe_analysis, after: run_verification }
verification:
  commands:
    - { name: tsc, run: npx tsc --noEmit }
  mcpChecks:
    - name: renders
      tool: run_verification
      arguments: { scriptId: color-bars }
      expect:
        - { path: isError, equals: false }
`;

test("loads a valid task and resolves the snapshot relative to the task file", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "snapshot"));
    await mkdir(path.join(dir, "tasks"));
    await writeFile(path.join(dir, "tasks", "t.yaml"), VALID_TASK);

    const task = await loadTask(path.join(dir, "tasks", "t.yaml"));
    assert.equal(task.id, "casting-bar-chart");
    assert.equal(task.startingRepoSnapshot, path.join(dir, "snapshot"));
    assert.equal(task.expectedTrajectory.requiredTools[0]!.argsMatch![0]!.equals, "color-bars");
    assert.equal(task.verification.mcpChecks[0]!.expect[0]!.equals, false);
    assert.match(task.sourceSha256, /^[0-9a-f]{64}$/);
});

test("reports every error with its field path", async () => {
    const dir = await tempDir();
    await writeFile(
        path.join(dir, "bad.yaml"),
        `
id: "bad id"
kind: other
startingRepoSnapshot: ./missing
expectedTrajectory:
  requiredTools:
    - { minCalls: 0 }
verification:
  mcpChecks:
    - { name: x, tool: y, expect: [{ path: a }] }
`
    );
    await assert.rejects(loadTask(path.join(dir, "bad.yaml")), (e: unknown) => {
        assert.ok(e instanceof ValidationError);
        const text = e.errors.join("\n");
        for (const fragment of [
            "id: may only contain",
            "kind: must be one of",
            "prompt: is required",
            "expectedTrajectory.requiredTools[0].name: is required",
            "expectedTrajectory.requiredTools[0].minCalls: must be between",
            "verification.mcpChecks[0].expect[0]: needs one of",
            "startingRepoSnapshot: folder not found"
        ]) {
            assert.ok(text.includes(fragment), `missing "${fragment}" in:\n${text}`);
        }
        return true;
    });
});

test("loads an experiment, expanding task folders and validating variants", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "snapshot"));
    await mkdir(path.join(dir, "tasks", "targeted"), { recursive: true });
    await writeFile(path.join(dir, "tasks", "targeted", "a.yaml"), VALID_TASK.replace("../snapshot", "../../snapshot"));
    await mkdir(path.join(dir, "variants", "v1"), { recursive: true });
    await writeFile(
        path.join(dir, "exp.yaml"),
        `
name: exp
tasks: [tasks]
variants:
  - { name: base, dir: variants/v1, include: [docs, AGENTS.md] }
agent: { adapter: claude-code, model: claude-x }
`
    );
    const config = await loadExperiment(path.join(dir, "exp.yaml"));
    assert.deepEqual(config.tasks, [path.join(dir, "tasks", "targeted", "a.yaml")]);
    assert.deepEqual(config.variants[0], { name: "base", dir: path.join(dir, "variants", "v1"), include: ["docs", "AGENTS.md"] });
    assert.equal(config.trials, 3);
    assert.equal(config.proxyPort, 9334);
    assert.equal(config.devServer?.port, 8090);
});

test("rejects which without resultMatch and maxCalls below minCalls", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "snapshot"));
    await writeFile(
        path.join(dir, "t.yaml"),
        `
id: t
kind: targeted
prompt: p
startingRepoSnapshot: snapshot
expectedTrajectory:
  requiredTools:
    - { name: run_verification, which: last }
    - { name: run_verification, minCalls: 3, maxCalls: 2, resultMatch: [{ path: isError, equals: false }], which: first }
`
    );
    await assert.rejects(loadTask(path.join(dir, "t.yaml")), (e: unknown) => {
        const text = (e as ValidationError).errors.join("\n");
        for (const fragment of [
            "requiredTools[0].which: only applies with resultMatch",
            "requiredTools[1].maxCalls: must not be less than minCalls",
            "requiredTools[1].which: must be one of any, last"
        ]) {
            assert.ok(text.includes(fragment), `missing "${fragment}" in:\n${text}`);
        }
        return true;
    });
});

test("rejects an unpinned model and a variant path outside its folder", async () => {
    const dir = await tempDir();
    await writeFile(
        path.join(dir, "exp.yaml"),
        `
name: exp
tasks: []
variants: [{ name: v, dir: ., include: [../x] }]
agent: { adapter: copilot-cli, model: auto }
`
    );
    await assert.rejects(loadExperiment(path.join(dir, "exp.yaml")), (e: unknown) => {
        const text = (e as ValidationError).errors.join("\n");
        assert.ok(text.includes("agent.model: pin a model"));
        assert.ok(text.includes("variants[0].include[0]: must be a relative path"));
        return true;
    });
});
