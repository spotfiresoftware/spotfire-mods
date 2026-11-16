/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { applyStartingPatches, pathsVariantReplaces, patchProblem, startHash } from "../src/patches.js";
import { tempDir } from "./helpers.js";

const diff = (file: string, before: string, after: string) =>
    `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-${before}\n+${after}\n`;

test("starting patches apply in order, and one that doesn't apply says so", async () => {
    const root = await tempDir();
    const ws = path.join(root, "ws");
    await mkdir(path.join(ws, "src"), { recursive: true });
    await writeFile(path.join(ws, "src", "a.ts"), "one\n");
    await writeFile(path.join(root, "1.patch"), diff("src/a.ts", "one", "two"));
    await writeFile(path.join(root, "2.patch"), diff("src/a.ts", "two", "three"));
    await applyStartingPatches(ws, [path.join(root, "1.patch"), path.join(root, "2.patch")]);
    assert.equal(await readFile(path.join(ws, "src", "a.ts"), "utf8"), "three\n");
    await assert.rejects(applyStartingPatches(ws, [path.join(root, "1.patch")]), /1\.patch does not apply/);
});

test("a starting patch may not change dependencies or live in the snapshot", async () => {
    const root = await tempDir();
    const snapshot = path.join(root, "snapshot");
    await mkdir(snapshot);
    const write = async (name: string, text: string) => {
        await writeFile(path.join(root, name), text);
        return path.join(root, name);
    };
    assert.equal(await patchProblem(await write("ok.patch", diff("src/a.ts", "a", "b")), snapshot), null);
    assert.match((await patchProblem(await write("dep.patch", diff("package.json", "a", "b")), snapshot))!, /package\.json/);
    assert.match((await patchProblem(await write("plain.patch", "-a\n+b\n"), snapshot))!, /not a git-style patch/);
    await writeFile(path.join(snapshot, "in.patch"), diff("src/a.ts", "a", "b"));
    assert.match((await patchProblem(path.join(snapshot, "in.patch"), snapshot))!, /inside the starting snapshot/);
    assert.match((await patchProblem(path.join(root, "missing.patch"), snapshot))!, /not found/);
});

test("the start's hash is the snapshot's without patches, and changes with a patch's contents", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, "p.patch"), diff("src/a.ts", "a", "b"));
    assert.equal(await startHash("abc", []), "abc");
    const one = await startHash("abc", [path.join(root, "p.patch")]);
    assert.notEqual(one, "abc");
    await writeFile(path.join(root, "p.patch"), diff("src/a.ts", "a", "c"));
    assert.notEqual(await startHash("abc", [path.join(root, "p.patch")]), one);
});

test("the runner can tell which patched paths the run's variant replaces", async () => {
    const root = await tempDir();
    await mkdir(path.join(root, "variant", "docs"), { recursive: true });
    await writeFile(path.join(root, "variant", "AGENTS.md"), "");
    const patch = path.join(root, "p.patch");
    await writeFile(patch, diff("AGENTS.md", "a", "b") + diff("docs/x.md", "a", "b") + diff("skills/s/SKILL.md", "a", "b"));
    const dir = path.join(root, "variant");
    assert.deepEqual((await pathsVariantReplaces([patch], { name: "v", dir })).sort(), ["AGENTS.md", "docs/x.md"]);
    assert.deepEqual(await pathsVariantReplaces([patch], { name: "v", dir, include: ["docs"] }), ["docs/x.md"]);
    assert.deepEqual(await pathsVariantReplaces([patch], { name: "v", dir, include: [".claude"], remove: ["skills"] }), ["skills/s/SKILL.md"]);
});