/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { hashTree } from "./fsUtil.js";
import { harnessRoot } from "./paths.js";
import { runProcess } from "./proc.js";
import type { HarnessInfo } from "./types.js";

let cached: Promise<HarnessInfo> | null = null;

/** Identifies the harness build, so runs graded by different harness code are not compared. */
export function harnessInfo(): Promise<HarnessInfo> {
    cached ??= (async () => {
        const pkg = JSON.parse(await readFile(path.join(harnessRoot, "package.json"), "utf8"));
        const git = await runProcess("git", ["rev-parse", "HEAD"], { cwd: harnessRoot, timeoutMs: 15_000 });
        return {
            version: String(pkg.version),
            gitCommit: git.exitCode === 0 ? git.stdout.trim() : null,
            // Uncommitted edits change the grading without changing the commit.
            sourceHash: await hashTree(path.join(harnessRoot, "dist", "src"))
        };
    })();
    return cached;
}
