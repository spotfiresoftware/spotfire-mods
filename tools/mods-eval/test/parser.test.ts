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
  - { name: minimal, dir: variants/v1, include: [], remove: [docs, AGENTS.md] }
agent: { adapter: claude-code, model: claude-x }
`
    );
    const config = await loadExperiment(path.join(dir, "exp.yaml"));
    assert.deepEqual(config.tasks, [path.join(dir, "tasks", "targeted", "a.yaml")]);
    assert.deepEqual(config.variants[0], { name: "base", dir: path.join(dir, "variants", "v1"), include: ["docs", "AGENTS.md"] });
    assert.deepEqual(config.variants[1], {
        name: "minimal",
        dir: path.join(dir, "variants", "v1"),
        include: [],
        remove: ["docs", "AGENTS.md"]
    });

    await writeFile(
        path.join(dir, "bad.yaml"),
        `
name: bad
tasks: [tasks]
variants:
  - { name: m, dir: variants/v1, remove: ["../outside", "."] }
agent: { adapter: claude-code, model: claude-x }
`
    );
    await assert.rejects(loadExperiment(path.join(dir, "bad.yaml")), /variants\[0\]\.remove\[0\][\s\S]*variants\[0\]\.remove\[1\]/);
    assert.equal(config.trials, 3);
    assert.equal(config.proxyPort, 9334);
    assert.equal(config.devServer?.port, 8090);

    await writeFile(
        path.join(dir, "models.yaml"),
        `
name: models
tasks: [tasks]
variants:
  - { name: v5-sonnet, dir: variants/v1 }
  - { name: v5-opus, dir: variants/v1, agent: { model: claude-opus-5-5, reasoningEffort: high } }
agent: { adapter: claude-code, model: claude-sonnet-5-5 }
`
    );
    const models = await loadExperiment(path.join(dir, "models.yaml"));
    assert.equal(models.variants[0]!.agent, undefined);
    assert.deepEqual(models.variants[1]!.agent, { model: "claude-opus-5-5", reasoningEffort: "high" });
    await writeFile(
        path.join(dir, "models-bad.yaml"),
        `
name: models
tasks: [tasks]
variants:
  - { name: v, dir: variants/v1, agent: { model: auto, adapter: copilot-cli } }
agent: { adapter: claude-code, model: claude-sonnet-5-5 }
`
    );
    await assert.rejects(loadExperiment(path.join(dir, "models-bad.yaml")), (e: unknown) => {
        const text = (e as ValidationError).errors.join("\n");
        assert.match(text, /variants\[0\]\.agent: only model and reasoningEffort can be set per variant, not adapter/);
        assert.match(text, /variants\[0\]\.agent\.model: pin a model/);
        return true;
    });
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

test("parses a judge rubric and resolves its reference; rejects a reference inside the snapshot", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "snapshot", "ref"), { recursive: true });
    await mkdir(path.join(dir, "references", "t"), { recursive: true });
    const task = (reference: string, rubric = "[{ id: sorted, text: Bars are sorted., critical: true }, { id: described, text: Described. }]") => `
id: t
kind: targeted
prompt: p
startingRepoSnapshot: snapshot
judge:
  reference: ${reference}
  rubric: ${rubric}
`;
    await writeFile(path.join(dir, "t.yaml"), task("references/t"));
    const loaded = await loadTask(path.join(dir, "t.yaml"));
    assert.equal(loaded.judge?.reference, path.join(dir, "references", "t"));
    assert.deepEqual(
        loaded.judge?.rubric.map((c) => [c.id, c.critical]),
        [
            ["sorted", true],
            ["described", false]
        ]
    );

    await writeFile(path.join(dir, "inside.yaml"), task("snapshot/ref"));
    await assert.rejects(loadTask(path.join(dir, "inside.yaml")), /judge.reference: must not be inside the starting snapshot/);
    await writeFile(path.join(dir, "missing.yaml"), task("references/none"));
    await assert.rejects(loadTask(path.join(dir, "missing.yaml")), /judge.reference: folder not found/);
    await writeFile(path.join(dir, "dup.yaml"), task("references/t", "[{ id: a, text: x, critical: yes }, { id: a, text: y }]"));
    await assert.rejects(loadTask(path.join(dir, "dup.yaml")), (e: unknown) => {
        const text = (e as ValidationError).errors.join("\n");
        assert.ok(text.includes("judge.rubric[0].critical: must be true or false"), text);
        assert.ok(text.includes("judge.rubric: criterion ids must be unique"), text);
        return true;
    });
});

test("parses the experiment's judge settings and resolves mock copy steps against the experiment folder", async () => {
    const dir = await tempDir();
    await writeFile(
        path.join(dir, "exp.yaml"),
        `
name: exp
tasks: []
variants: [{ name: v, dir: . }]
agent:
  adapter: mock
  mockSteps: [{ copy: { from: refs/solution } }]
judge: { model: claude-judge, votes: 3 }
`
    );
    const config = await loadExperiment(path.join(dir, "exp.yaml")).catch((e: ValidationError) => {
        // An empty task list is fine for this test; only the parsed parts matter.
        throw e;
    });
    assert.deepEqual(config.judge, { model: "claude-judge", votes: 3 });
    assert.deepEqual(config.agent.mockSteps, [{ copy: { from: path.join(dir, "refs", "solution"), to: "." } }]);

    await writeFile(path.join(dir, "bad.yaml"), `name: e\ntasks: []\nvariants: [{ name: v, dir: . }]\nagent: { adapter: mock }\njudge: { model: auto, votes: 0 }\n`);
    await assert.rejects(loadExperiment(path.join(dir, "bad.yaml")), (e: unknown) => {
        const text = (e as ValidationError).errors.join("\n");
        assert.ok(text.includes("judge.model: pin a model"), text);
        assert.ok(text.includes("judge.votes: must be between"), text);
        return true;
    });
});

test("resolves startReference against the experiment folder and requires it to exist", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "runs", "calibration"), { recursive: true });
    const yaml = (refs: string) => `name: exp\ntasks: []\nvariants: [{ name: v, dir: . }]\nagent: { adapter: mock }\nstartReference: ${refs}\n`;
    await writeFile(path.join(dir, "exp.yaml"), yaml("[runs/calibration]"));
    const config = await loadExperiment(path.join(dir, "exp.yaml"));
    assert.deepEqual(config.startReference, [path.join(dir, "runs", "calibration")]);

    await writeFile(path.join(dir, "missing.yaml"), yaml("[runs/nope]"));
    await assert.rejects(loadExperiment(path.join(dir, "missing.yaml")), (e: unknown) => {
        assert.match((e as ValidationError).errors.join("\n"), /startReference\[0\]: folder not found: .*nope; run the calibration experiment first/);
        return true;
    });
});

test("resolves spotfire.fixture against the experiment folder and requires it to exist", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "fixtures", "ads"), { recursive: true });
    const yaml = (fixture: string) => `name: exp\ntasks: []\nvariants: [{ name: v, dir: . }]\nagent: { adapter: mock }\nspotfire: { fixture: ${fixture} }\n`;
    await writeFile(path.join(dir, "exp.yaml"), yaml("fixtures/ads"));
    assert.equal((await loadExperiment(path.join(dir, "exp.yaml"))).spotfireFixtureDir, path.join(dir, "fixtures", "ads"));

    await writeFile(path.join(dir, "missing.yaml"), yaml("fixtures/nope"));
    await assert.rejects(loadExperiment(path.join(dir, "missing.yaml")), (e: unknown) => {
        assert.match((e as ValidationError).errors.join("\n"), /spotfire\.fixture: folder not found: .*nope/);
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

test("parses the user's facts and rejects duplicate fact ids", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "snapshot"));
    const task = (knows: string) => `
id: t
kind: targeted
prompt: p
startingRepoSnapshot: snapshot
user:
  knows: ${knows}
`;
    await writeFile(
        path.join(dir, "t.yaml"),
        task(`
    - id: underperforming
      fact: "An asset is underperforming when its monthly production is below 80% of its type curve for 3 months in a row."
    - { id: boe, fact: Production is in barrels of oil equivalent. }`)
    );
    const loaded = await loadTask(path.join(dir, "t.yaml"));
    assert.deepEqual(
        loaded.user?.knows.map((k) => k.id),
        ["underperforming", "boe"]
    );
    assert.match(loaded.user!.knows[0]!.fact, /below 80%/);

    await writeFile(path.join(dir, "dup.yaml"), task(`[{ id: a, fact: x }, { id: a, fact: y }, { id: b, fact: "" }]`));
    await assert.rejects(loadTask(path.join(dir, "dup.yaml")), (e: unknown) => {
        const text = (e as ValidationError).errors.join("\n");
        assert.ok(text.includes("user.knows: fact ids must be unique: a"), text);
        assert.ok(text.includes("user.knows[2].fact: must be a non-empty string"), text);
        return true;
    });
});

test("merges the criteria of judge.include files after the task's own", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "snapshot"));
    await mkdir(path.join(dir, "shared"));
    await writeFile(path.join(dir, "shared", "a.yaml"), "- { id: no-names, critical: true, text: No hard-coded names. }\n");
    await writeFile(path.join(dir, "shared", "b.yaml"), "- { id: described, text: Described. }\n");
    const task = (judge: string) => `
id: t
kind: targeted
prompt: p
startingRepoSnapshot: snapshot
judge:
${judge}
`;
    await writeFile(path.join(dir, "t.yaml"), task("  rubric: [{ id: sorted, text: Sorted. }]\n  include: [shared/a.yaml, shared/b.yaml]"));
    const loaded = await loadTask(path.join(dir, "t.yaml"));
    assert.deepEqual(
        loaded.judge?.rubric.map((c) => [c.id, c.critical]),
        [
            ["sorted", false],
            ["no-names", true],
            ["described", false]
        ]
    );
    assert.deepEqual(loaded.judge?.include, [path.join(dir, "shared", "a.yaml"), path.join(dir, "shared", "b.yaml")]);

    await writeFile(path.join(dir, "only.yaml"), task("  include: [shared/a.yaml]"));
    assert.deepEqual((await loadTask(path.join(dir, "only.yaml"))).judge?.rubric.map((c) => c.id), ["no-names"]);

    await writeFile(path.join(dir, "dup.yaml"), task("  rubric: [{ id: described, text: Mine. }]\n  include: [shared/b.yaml]"));
    await assert.rejects(loadTask(path.join(dir, "dup.yaml")), /judge.rubric: criterion ids must be unique \(also across judge.include\): described/);

    await writeFile(path.join(dir, "missing.yaml"), task("  include: [shared/none.yaml]"));
    await assert.rejects(loadTask(path.join(dir, "missing.yaml")), /judge.include\[0\]: file not found/);
});
