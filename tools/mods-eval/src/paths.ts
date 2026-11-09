/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Compiled to dist/src/paths.js, so the package root is two levels up.
export const harnessRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const defaultRunsDir = path.join(harnessRoot, "runs");
export const defaultKeptModsDir = path.join(harnessRoot, "kept-mods");
export const defaultCacheRoot = path.join(harnessRoot, ".cache", "node_modules");
/** Where `run --resume` moves the runs it runs again, inside the experiment folder. */
export const SUPERSEDED_DIR = "superseded";
export const defaultMockSpec = path.join(harnessRoot, "mock", "spotfire.yaml");
/** The mod that builds the tables the tasks run against in live Spotfire. */
export const spotfireFixtureDir = path.join(harnessRoot, "fixtures", "spotfire");
/** The API declarations the agents see, from the starting snapshot. */
export const defaultApiDts = path.join(
    harnessRoot,
    "snapshots",
    "starter",
    "node_modules",
    "@spotfire",
    "mods-api",
    "action-mods",
    "api.d.ts"
);

/**
 * Workspaces must not be under the user's home: Claude Code loads CLAUDE.md from every ancestor
 * directory, and the home directory usually has a `.claude` folder.
 */
export const defaultWorkRoot =
    process.platform === "win32" ? path.join(path.parse(os.tmpdir()).root, "mods-eval") : "/tmp/mods-eval";
