/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { createSealedEnv, findAncestorMarkers } from "../src/sealedEnv.js";
import { tempDir } from "./helpers.js";

test("finds instruction files in ancestor folders", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "a", ".claude"), { recursive: true });
    await writeFile(path.join(dir, "a", "CLAUDE.md"), "");
    const ws = path.join(dir, "a", "b", "ws");
    await mkdir(ws, { recursive: true });
    await writeFile(path.join(ws, "AGENTS.md"), "the workspace's own file is not an ancestor marker");

    const found = await findAncestorMarkers(ws);
    assert.ok(found.includes(path.join(dir, "a", "CLAUDE.md")));
    assert.ok(found.includes(path.join(dir, "a", ".claude")));
    assert.ok(!found.includes(path.join(ws, "AGENTS.md")));
});

test("the sealed environment drops unlisted variables and points every home at a fresh folder", async () => {
    const dir = await tempDir();
    process.env.MODS_EVAL_TEST_SECRET = "do-not-leak";
    process.env.MODS_EVAL_TEST_PASS = "ok";
    try {
        const sealed = await createSealedEnv(dir, { passThrough: ["MODS_EVAL_TEST_PASS"], extra: { X: "1" } });
        const env = sealed.env;
        assert.equal(env.MODS_EVAL_TEST_SECRET, undefined);
        assert.equal(env.MODS_EVAL_TEST_PASS, "ok");
        assert.equal(env.X, "1");
        for (const name of ["ANTHROPIC_API_KEY", "GH_TOKEN", "GITHUB_TOKEN", "COPILOT_GITHUB_TOKEN"]) {
            assert.equal(env[name], undefined, `${name} must not be inherited`);
        }
        for (const name of ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "CLAUDE_CONFIG_DIR", "COPILOT_HOME"]) {
            assert.ok(env[name]!.startsWith(sealed.homeDir), `${name} is under the sealed home`);
            assert.ok((await stat(env[name]!)).isDirectory());
        }
        assert.equal((await stat(env.GIT_CONFIG_GLOBAL!)).size, 0);
        assert.equal(env.GIT_CONFIG_NOSYSTEM, "1");
        assert.ok(env.PATH ?? env.Path, "PATH is kept so tools can be found");
    } finally {
        delete process.env.MODS_EVAL_TEST_SECRET;
        delete process.env.MODS_EVAL_TEST_PASS;
    }
});
