/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { exists, hashTree } from "../src/fsUtil.js";
import { CacheError, restoreNodeModules } from "../src/nodeModulesCache.js";
import { runShell } from "../src/proc.js";
import { tempDir } from "./helpers.js";

/** A snapshot with one local tarball dependency, so npm ci needs no network. */
async function makeSnapshot(dir: string): Promise<string> {
    const dep = path.join(dir, "dep");
    const snapshot = path.join(dir, "snapshot");
    await mkdir(dep, { recursive: true });
    await mkdir(snapshot, { recursive: true });
    await writeFile(path.join(dep, "package.json"), JSON.stringify({ name: "dep", version: "1.0.0" }));
    await writeFile(path.join(dep, "index.js"), "module.exports = 42;\n");
    const pack = await runShell("npm pack --pack-destination ../snapshot", { cwd: dep, timeoutMs: 120_000 });
    assert.equal(pack.exitCode, 0, pack.stderr);
    await writeFile(
        path.join(snapshot, "package.json"),
        JSON.stringify({
            name: "fixture",
            version: "1.0.0",
            // Would fail while filling the cache: the harness strips root lifecycle scripts there.
            scripts: { postinstall: "node -e \"process.exit(1)\"" },
            dependencies: { dep: "file:dep-1.0.0.tgz" }
        })
    );
    const lock = await runShell("npm install --package-lock-only --ignore-scripts --no-audit --no-fund", {
        cwd: snapshot,
        timeoutMs: 120_000
    });
    assert.equal(lock.exitCode, 0, lock.stderr);
    // As the snapshot scripts leave it: no checksum for local tarballs, so npm installs the file, not its cache.
    const lockPath = path.join(snapshot, "package-lock.json");
    const lockJson = JSON.parse(await readFile(lockPath, "utf8"));
    for (const entry of Object.values<{ resolved?: string; integrity?: string }>(lockJson.packages ?? {})) {
        if (entry.resolved?.startsWith("file:")) {
            delete entry.integrity;
        }
    }
    await writeFile(lockPath, JSON.stringify(lockJson, null, 2));
    return snapshot;
}

test("fills the cache on a miss, reuses it on a hit, and the workspace copy cannot change it", async () => {
    const dir = await tempDir();
    const snapshot = await makeSnapshot(dir);
    const cacheRoot = path.join(dir, "cache");
    const ws1 = path.join(dir, "ws1");
    const ws2 = path.join(dir, "ws2");
    await mkdir(ws1);
    await mkdir(ws2);

    const first = await restoreNodeModules({ snapshotDir: snapshot, workspaceDir: ws1, cacheRoot });
    assert.equal(first.hit, false);
    assert.equal(await readFile(path.join(ws1, "node_modules/dep/index.js"), "utf8"), "module.exports = 42;\n");
    const entry = path.join(cacheRoot, first.key);
    const cacheHash = await hashTree(entry);

    await writeFile(path.join(ws1, "node_modules/dep/index.js"), "tampered");
    await writeFile(path.join(ws1, "node_modules/dep/extra.js"), "added by the agent");
    assert.equal(await hashTree(entry), cacheHash, "the cache must not change when the workspace copy does");

    const second = await restoreNodeModules({ snapshotDir: snapshot, workspaceDir: ws2, cacheRoot });
    assert.deepEqual(second, { key: first.key, hit: true });
    assert.equal(await readFile(path.join(ws2, "node_modules/dep/index.js"), "utf8"), "module.exports = 42;\n");

    // The tarball rebuilt with the same version: package-lock.json is unchanged, the cache entry must not be reused.
    await writeFile(path.join(dir, "dep", "index.js"), "module.exports = 43;\n");
    const repack = await runShell("npm pack --pack-destination ../snapshot", { cwd: path.join(dir, "dep"), timeoutMs: 120_000 });
    assert.equal(repack.exitCode, 0, repack.stderr);
    const ws3 = path.join(dir, "ws3");
    await mkdir(ws3);
    const third = await restoreNodeModules({ snapshotDir: snapshot, workspaceDir: ws3, cacheRoot });
    assert.equal(third.hit, false);
    assert.notEqual(third.key, first.key);
    assert.equal(await readFile(path.join(ws3, "node_modules/dep/index.js"), "utf8"), "module.exports = 43;\n");
});

test("a missing file: dependency points at npm run snapshot", async () => {
    const dir = await tempDir();
    await writeFile(
        path.join(dir, "package.json"),
        JSON.stringify({ devDependencies: { "@spotfire/mods-sdk": "file:vendor/spotfire-mods-sdk-1.3.0.tgz" } })
    );
    await writeFile(path.join(dir, "package-lock.json"), "{}");
    await assert.rejects(
        restoreNodeModules({ snapshotDir: dir, workspaceDir: dir, cacheRoot: path.join(dir, "c") }),
        (e: unknown) => e instanceof CacheError && /file:vendor\/spotfire-mods-sdk-1\.3\.0\.tgz.*npm run snapshot/.test(e.message)
    );
});

test("a snapshot without package-lock.json is an error", async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, "package.json"), "{}");
    await assert.rejects(
        restoreNodeModules({ snapshotDir: dir, workspaceDir: dir, cacheRoot: path.join(dir, "c") }),
        (e: unknown) => e instanceof CacheError && /package-lock.json/.test(e.message)
    );
    assert.equal(await exists(path.join(dir, "c")), false);
});
