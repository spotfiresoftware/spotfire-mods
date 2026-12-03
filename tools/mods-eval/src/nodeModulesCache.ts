/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { cp, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { exists, sha256, sha256File, tail } from "./fsUtil.js";
import { runShell } from "./proc.js";

export class CacheError extends Error {}

/** Root lifecycle scripts are dropped while filling the cache: they may need project files it doesn't have. */
const ROOT_LIFECYCLE_SCRIPTS = ["preinstall", "install", "postinstall", "prepare", "prepublish"];

export function cacheKey(lockfile: string, localPackages: string[] = []): string {
    return sha256([lockfile, process.version, `${process.platform}-${process.arch}`, ...localPackages].join("\n"));
}

/**
 * The snapshot's `file:` dependencies (the vendored @spotfire tarballs) by content: package-lock.json records no
 * integrity for them, so a rebuilt tarball would otherwise get the cache of the one before it.
 */
async function localPackageHashes(snapshotDir: string): Promise<string[]> {
    const pkg = JSON.parse(await readFile(path.join(snapshotDir, "package.json"), "utf8"));
    const hashes: string[] = [];
    for (const deps of [pkg.dependencies, pkg.devDependencies]) {
        for (const [name, spec] of Object.entries<string>(deps ?? {})) {
            const file = spec.startsWith("file:") ? path.resolve(snapshotDir, spec.slice(5)) : null;
            if (file && (await exists(file)) && (await stat(file)).isFile()) {
                hashes.push(`${name}=${await sha256File(file)}`);
            }
        }
    }
    return hashes.sort();
}

/**
 * Copies `node_modules` for the snapshot's `package-lock.json` into the workspace, filling the cache with
 * `npm ci` on a miss. The workspace gets a copy, so nothing the agent installs can change the cache.
 */
export async function restoreNodeModules(opts: {
    snapshotDir: string;
    workspaceDir: string;
    cacheRoot: string;
    logFile?: string;
}): Promise<{ key: string; hit: boolean }> {
    const lockPath = path.join(opts.snapshotDir, "package-lock.json");
    if (!(await exists(lockPath))) {
        throw new CacheError(`${lockPath} not found; run npm install in the snapshot once and keep package-lock.json`);
    }
    const lockfile = await readFile(lockPath, "utf8");
    const key = cacheKey(lockfile, await localPackageHashes(opts.snapshotDir));
    const entry = path.join(opts.cacheRoot, key);
    const hit = await exists(entry);
    if (!hit) {
        await checkLocalDependencies(opts.snapshotDir);
        await fillCache(opts.snapshotDir, entry, opts.logFile);
    }
    const modules = path.join(entry, "node_modules");
    if (await exists(modules)) {
        await cp(modules, path.join(opts.workspaceDir, "node_modules"), { recursive: true, verbatimSymlinks: true });
    }
    return { key, hit };
}

/** `file:` dependencies (e.g. the vendored @spotfire tarballs) are not committed; say how to recreate them. */
async function checkLocalDependencies(snapshotDir: string): Promise<void> {
    const pkg = JSON.parse(await readFile(path.join(snapshotDir, "package.json"), "utf8"));
    const missing: string[] = [];
    for (const deps of [pkg.dependencies, pkg.devDependencies]) {
        for (const spec of Object.values<string>(deps ?? {})) {
            if (spec.startsWith("file:") && !(await exists(path.resolve(snapshotDir, spec.slice(5))))) {
                missing.push(spec);
            }
        }
    }
    if (missing.length > 0) {
        throw new CacheError(
            `${snapshotDir} is missing ${missing.join(", ")}; run \`npm run snapshot\` in tools/mods-eval to rebuild it`
        );
    }
}

async function fillCache(snapshotDir: string, entry: string, logFile?: string): Promise<void> {
    const staging = `${entry}.tmp-${process.pid}`;
    const project = path.join(staging, "project");
    const out = path.join(staging, "out");
    await rm(staging, { recursive: true, force: true });
    try {
        // The whole snapshot, so relative `file:` dependencies and .npmrc resolve as in the workspace.
        await cp(snapshotDir, project, {
            recursive: true,
            filter: (src) => !["node_modules", ".git"].includes(path.basename(src))
        });
        const pkgPath = path.join(project, "package.json");
        const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
        for (const script of ROOT_LIFECYCLE_SCRIPTS) {
            delete pkg.scripts?.[script];
        }
        await writeFile(pkgPath, JSON.stringify(pkg, null, 2));
        // The harness's own environment: npm may need the user's registry configuration.
        const result = await runShell("npm ci --no-audit --no-fund", {
            cwd: project,
            timeoutMs: 15 * 60_000,
            stdoutFile: logFile
        });
        if (result.exitCode !== 0) {
            throw new CacheError(
                `npm ci failed while filling the node_modules cache (exit ${result.exitCode}${
                    result.timedOut ? ", timed out" : ""
                }): ${tail(result.stderr || result.stdout, 2000)}`
            );
        }
        await mkdir(out, { recursive: true });
        if (await exists(path.join(project, "node_modules"))) {
            await renameRetrying(path.join(project, "node_modules"), path.join(out, "node_modules"));
        }
        await renameRetrying(out, entry);
    } finally {
        await rm(staging, { recursive: true, force: true });
    }
}

/**
 * Renames a folder npm has just written, retrying for a while on Windows' EPERM/EBUSY/EACCES: a virus scanner or the
 * search indexer holds new files open for a moment (seen 3 Dec when filling the cache for a rebuilt snapshot).
 */
async function renameRetrying(from: string, to: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
        try {
            await rename(from, to);
            return;
        } catch (e) {
            const code = (e as NodeJS.ErrnoException).code;
            if (attempt >= 20 || !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) {
                throw e;
            }
            await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        }
    }
}
