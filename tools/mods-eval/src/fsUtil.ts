/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

export function sha256(data: string | Buffer): string {
    return createHash("sha256").update(data).digest("hex");
}

export async function sha256File(file: string): Promise<string> {
    return sha256(await readFile(file));
}

export function toPosix(p: string): string {
    return p.split(path.sep).join("/");
}

export function isInside(child: string, parent: string): boolean {
    const rel = path.relative(parent, child);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** Workspace-relative POSIX path when inside the workspace, otherwise the absolute path. */
export function workspaceRelative(file: string, workspaceDir: string): string {
    const abs = path.resolve(workspaceDir, file);
    return isInside(abs, workspaceDir) ? toPosix(path.relative(workspaceDir, abs)) : abs;
}

export async function exists(p: string): Promise<boolean> {
    try {
        await stat(p);
        return true;
    } catch {
        return false;
    }
}

/** All files under `root`, as sorted POSIX paths relative to `root`. */
export async function listFiles(root: string, skip: (name: string) => boolean = () => false): Promise<string[]> {
    const out: string[] = [];
    async function walk(dir: string): Promise<void> {
        for (const entry of await readdir(dir, { withFileTypes: true })) {
            if (skip(entry.name)) {
                continue;
            }
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                await walk(full);
            } else {
                out.push(toPosix(path.relative(root, full)));
            }
        }
    }
    await walk(root);
    return out.sort();
}

/** Hash of every file path and content under `root`. */
export async function hashTree(root: string): Promise<string> {
    const lines: string[] = [];
    for (const rel of await listFiles(root)) {
        lines.push(`${rel}\0${await sha256File(path.join(root, rel))}`);
    }
    return sha256(lines.join("\n"));
}

export function aggregateHash(files: Record<string, string>): string {
    return sha256(
        Object.keys(files)
            .sort()
            .map((k) => `${k}\0${files[k]}`)
            .join("\n")
    );
}

export function tail(text: string, maxChars: number): string {
    return text.length <= maxChars ? text : "…" + text.slice(text.length - maxChars);
}
