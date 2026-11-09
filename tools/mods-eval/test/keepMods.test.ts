/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { test } from "node:test";
import path from "node:path";
import { McpClient } from "../src/mcpClient.js";
import { keepMod, keepRun, serveModDirectory } from "../src/mods.js";
import { defaultMockSpec } from "../src/paths.js";
import { loadMockSpec, startMockSpotfire } from "../src/mockSpotfire.js";
import { tempDir } from "./helpers.js";

test("keeps a loadable mod, serves unique ids, and collects a README", async () => {
    const root = await tempDir();
    const workspace = path.join(root, "workspace");
    const experiment = path.join(root, "experiment");
    const collection = path.join(root, "collection");
    await mkdir(path.join(workspace, "build"), { recursive: true });
    await mkdir(path.join(workspace, "skills", "one"), { recursive: true });
    await writeFile(path.join(workspace, "build", "action.js"), "export default 1;");
    await writeFile(path.join(workspace, "skills", "one", "SKILL.md"), "# skill");
    await writeFile(path.join(workspace, "mod-manifest.json"), JSON.stringify({
        id: "starter", name: "Starter", icon: "icon.svg", files: ["skills/one/SKILL.md", "missing.txt"],
        scripts: [{ file: "build/action.js" }]
    }));
    await writeFile(path.join(workspace, "icon.svg"), "<svg/>");
    const mod = path.join(experiment, "v one", "task", "trial-1", "mod");
    const run = path.dirname(mod);
    await mkdir(run, { recursive: true });
    await writeFile(path.join(run, "run.json"), JSON.stringify({ taskId: "task", taskFile: path.join(root, "task.yaml") }));
    await writeFile(path.join(run, "report.json"), JSON.stringify({ outcome: "pass" }));
    await writeFile(path.join(root, "task.yaml"), "prompt: do the thing\n");
    const kept = await keepMod(workspace, mod);
    assert.equal(kept.kept, "mod");
    assert.equal(await readFile(path.join(mod, "build", "action.js"), "utf8"), "export default 1;");
    assert.match(await readFile(path.join(mod, "MISSING.txt"), "utf8"), /missing\.txt/);

    const served = await serveModDirectory(mod, { port: 0, identity: { id: "starter-v-one-task-t1", name: "task (v one #1)" } });
    try {
        const manifest = (await (await fetch(`${served.url}mod-manifest.json`)).json()) as { id: string; name: string };
        assert.equal(manifest.id, "starter-v-one-task-t1");
        assert.equal(manifest.name, "task (v one #1)");
        assert.equal((await fetch(`${served.url}build/action.js`)).status, 200);

        const mock = await startMockSpotfire(await loadMockSpec(defaultMockSpec), { port: 0 });
        const client = new McpClient(mock.url);
        try {
            await client.initialize();
            const result = await client.callTool("connect_mod", { ServerUrl: served.url, AddVisualization: false });
            assert.match(JSON.stringify(result), /starter-v-one-task-t1/);
        } finally {
            await client.close();
            await mock.stop();
        }
    } finally {
        await served.stop();
    }

    const collected = await keepRun(experiment, "v one/task/trial-1", collection);
    assert.equal(collected.manifest.id, "starter-v-one-task-t1");
    assert.match(await readFile(path.join(collected.folder, "README.md"), "utf8"), /do the thing/);
});
