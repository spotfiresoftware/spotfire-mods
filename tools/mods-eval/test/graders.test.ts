/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { GRADER_SCRIPTS_DIR, GRADING_DIR, graderEntrySource, installGraders, sourceOfScript } from "../src/graders.js";
import { tempDir } from "./helpers.js";

test("installs a grader for an agent's script with its parameters, and restores the agent's mod", async () => {
    const ws = await tempDir();
    const manifest = {
        id: "starter",
        scripts: [{ id: "add-page", file: "build/actions/add-page.js", parameters: [{ name: "dataTable", type: "DataTable" }] }]
    };
    const original = JSON.stringify(manifest, null, 4);
    await writeFile(path.join(ws, "mod-manifest.json"), original);
    await mkdir(path.join(ws, "src", "scripts", "actions"), { recursive: true });
    await writeFile(path.join(ws, "src", "scripts", "actions", "add-page.ts"), "RegisterEntryPoint(() => 1);");
    const graderFile = path.join(ws, "rerun.ts");
    await writeFile(graderFile, "export function grade() { return 1; }");
    const builds: string[] = [];
    const build = async () => {
        builds.push(await readFile(path.join(ws, "mod-manifest.json"), "utf8"));
        return { ok: true, output: "" };
    };

    const r = await installGraders(
        ws,
        [
            { id: "mods-eval-grader-rerun-1", file: graderFile, targetScriptId: "add-page" },
            { id: "mods-eval-grader-rerun-2", file: graderFile, targetScriptId: "missing" }
        ],
        build
    );
    assert.deepEqual(r.installed, ["mods-eval-grader-rerun-1"]);
    assert.deepEqual(r.problems, ["mods-eval-grader-rerun-2: the agent's script missing is not in mod-manifest.json"]);
    const added = JSON.parse(builds[0]!).scripts[1];
    assert.equal(added.id, "mods-eval-grader-rerun-1");
    assert.equal(added.file, "build/mods-eval-graders/mods-eval-grader-rerun-1.js");
    assert.deepEqual(added.parameters, [{ name: "dataTable", type: "DataTable" }]);
    const entry = await readFile(path.join(ws, GRADER_SCRIPTS_DIR, "mods-eval-grader-rerun-1.ts"), "utf8");
    // The capture module comes first, then the agent's module, then the grader.
    assert.ok(entry.indexOf('import "../../mods-eval-grading/capture"') < entry.indexOf('import "../actions/add-page"'));
    assert.match(entry, /import \{ grade \} from "\.\.\/\.\.\/mods-eval-grading\/mods-eval-grader-rerun-1"/);
    assert.ok(existsSync(path.join(ws, GRADING_DIR, "capture.ts")));

    await r.restore();
    assert.equal(await readFile(path.join(ws, "mod-manifest.json"), "utf8"), original);
    assert.equal(existsSync(path.join(ws, GRADING_DIR)), false);
    assert.equal(existsSync(path.join(ws, GRADER_SCRIPTS_DIR)), false);
    assert.equal(builds.length, 2);
});

test("finds a script's source from its built file, in a subfolder or not", async () => {
    const ws = await tempDir();
    await mkdir(path.join(ws, "src", "scripts", "tools"), { recursive: true });
    await writeFile(path.join(ws, "src", "scripts", "tools", "a.ts"), "");
    await writeFile(path.join(ws, "src", "scripts", "b.js"), "");
    assert.equal(sourceOfScript(ws, { file: "build/tools/a.js" }), path.join(ws, "src", "scripts", "tools", "a.ts"));
    assert.equal(sourceOfScript(ws, { file: "./build/b.js" }), path.join(ws, "src", "scripts", "b.js"));
    assert.equal(sourceOfScript(ws, { file: "build/c.js" }), null);
    assert.match(graderEntrySource("g", path.join(ws, "src", "scripts", "b.js"), path.join(ws, GRADER_SCRIPTS_DIR, "g.ts")), /import "\.\.\/b";/);
});
