/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { harnessRoot } from "../paths.js";

export interface CliBin {
    /** Executable to spawn. */
    command: string;
    /** Arguments that precede the CLI's own arguments. */
    prefixArgs: string[];
    packageDir: string;
    packageVersion: string;
}

/**
 * Resolves an agent CLI pinned in this package's devDependencies. Never falls back to a global install,
 * so the CLI version is the one recorded in package.json.
 */
export async function resolveCliBin(packageName: string, binName: string): Promise<CliBin> {
    const packageDir = path.join(harnessRoot, "node_modules", ...packageName.split("/"));
    let pkg: { version?: string; bin?: string | Record<string, string> };
    try {
        pkg = JSON.parse(await readFile(path.join(packageDir, "package.json"), "utf8"));
    } catch {
        throw new Error(`${packageName} is not installed in ${harnessRoot}; run npm install there`);
    }
    const rel = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.[binName];
    if (!rel) {
        throw new Error(`${packageName} has no "${binName}" executable`);
    }
    const binPath = path.join(packageDir, rel);
    const isScript = /\.(c|m)?js$/i.test(binPath);
    return {
        // Run scripts with node directly: no shell, so prompts need no shell quoting.
        command: isScript ? process.execPath : binPath,
        prefixArgs: isScript ? [binPath] : [],
        packageDir,
        packageVersion: pkg.version ?? "unknown"
    };
}
