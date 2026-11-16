/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// A task's starting patches: changes applied to the copied snapshot before the agent starts, e.g. a bug put back into
// a fixed project. They are applied before the variant and the git baseline, so the agent sees ordinary code and its
// diff is measured from the patched state.
import { readdir, readFile } from "node:fs/promises";
import { exists, isInside, sha256, tail } from "./fsUtil.js";
import { runProcess } from "./proc.js";
import type { KnowledgeVariant } from "./types.js";

/** Files whose change would make the restored node_modules, keyed on the snapshot's lockfile, wrong. */
const DEPENDENCY_FILES = ["package.json", "package-lock.json"];

/** The paths a git-style patch touches, from its `diff --git a/... b/...` headers. */
export function patchedPaths(patch: string): string[] {
    const paths = new Set<string>();
    for (const m of patch.matchAll(/^diff --git a\/(\S+) b\/(\S+)$/gm)) {
        paths.add(m[1]!);
        paths.add(m[2]!);
    }
    return [...paths];
}

/** Why a starting patch can't be used, or null. */
export async function patchProblem(patchFile: string, snapshotDir: string): Promise<string | null> {
    if (!(await exists(patchFile))) {
        return `file not found: ${patchFile}`;
    }
    if (isInside(patchFile, snapshotDir)) {
        return "must not be inside the starting snapshot, where the agent would see it";
    }
    const paths = patchedPaths(await readFile(patchFile, "utf8"));
    if (paths.length === 0) {
        return "not a git-style patch: no `diff --git` headers";
    }
    const dependencies = paths.filter((p) => DEPENDENCY_FILES.includes(p));
    if (dependencies.length > 0) {
        return `changes ${dependencies.join(", ")}; node_modules follows the snapshot's lockfile, so change the snapshot instead`;
    }
    return null;
}

/** The patched paths that a variant replaces or removes, which the variant would undo. */
export async function pathsVariantReplaces(patches: string[], variant: KnowledgeVariant): Promise<string[]> {
    const entries = [...(variant.include ?? (await readdir(variant.dir))), ...(variant.remove ?? [])].map((e) =>
        e.replace(/\\/g, "/").replace(/\/+$/, "")
    );
    const hit = new Set<string>();
    for (const patch of patches) {
        for (const p of patchedPaths(await readFile(patch, "utf8"))) {
            if (entries.some((e) => p === e || p.startsWith(`${e}/`))) {
                hit.add(p);
            }
        }
    }
    return [...hit];
}

/** Applies the patches in order in `workspaceDir`, which must not be inside a git work tree yet. */
export async function applyStartingPatches(workspaceDir: string, patches: string[]): Promise<void> {
    for (const patch of patches) {
        // Without autocrlf, so a patched file keeps its line endings.
        const r = await runProcess("git", ["-c", "core.autocrlf=false", "-c", "core.safecrlf=false", "apply", "--whitespace=nowarn", patch], {
            cwd: workspaceDir,
            timeoutMs: 60_000
        });
        if (r.exitCode !== 0) {
            throw new Error(`starting patch ${patch} does not apply: ${tail(r.stderr || r.spawnError || r.stdout, 1000)}`);
        }
    }
}

/** The start's hash: the snapshot's, combined with the patches' contents when there are any. */
export async function startHash(snapshotSha256: string, patches: string[]): Promise<string> {
    if (patches.length === 0) {
        return snapshotSha256;
    }
    const parts = [snapshotSha256];
    for (const p of patches) {
        parts.push(sha256(await readFile(p)));
    }
    return sha256(parts.join("\n"));
}
