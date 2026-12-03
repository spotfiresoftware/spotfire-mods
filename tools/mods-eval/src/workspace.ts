/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { aggregateHash, exists, listFiles, sha256File, tail } from "./fsUtil.js";
import { runProcess } from "./proc.js";
import type { Fingerprint, KnowledgeVariant } from "./types.js";

/** Where a variant's `sdkKnowledge` goes: knowledge shipped inside the mods SDK package rather than in the project. */
export const SDK_KNOWLEDGE_DIR = "node_modules/@spotfire/mods-sdk/knowledge";

/** Paths an agent reads as instructions, knowledge or configuration. */
export const AGENT_VISIBLE_ROOTS = [
    "docs",
    SDK_KNOWLEDGE_DIR,
    "AGENTS.md",
    "CLAUDE.md",
    "CLAUDE.local.md",
    "GEMINI.md",
    ".claude",
    ".github",
    ".agents",
    ".vscode",
    ".mcp.json",
    "skills"
];

const SKIPPED = new Set(["node_modules", ".git"]);

export function isKnowledgePath(relPosix: string): boolean {
    return AGENT_VISIBLE_ROOTS.some((root) => relPosix === root || relPosix.startsWith(root + "/"));
}

export async function copySnapshot(snapshotDir: string, workspaceDir: string): Promise<void> {
    await mkdir(workspaceDir, { recursive: true });
    await cp(snapshotDir, workspaceDir, {
        recursive: true,
        filter: (src) => !SKIPPED.has(path.basename(src))
    });
}

/** Replaces each included path of the workspace with the variant's copy; paths missing from the variant are an error. */
export async function applyVariant(variant: KnowledgeVariant, workspaceDir: string): Promise<string[]> {
    const entries = variant.include ?? (await readdir(variant.dir)).filter((e) => !SKIPPED.has(e));
    for (const entry of entries) {
        const src = path.join(variant.dir, entry);
        if (!(await exists(src))) {
            throw new Error(`variant ${variant.name}: ${src} does not exist`);
        }
        const dest = path.join(workspaceDir, entry);
        await rm(dest, { recursive: true, force: true });
        await mkdir(path.dirname(dest), { recursive: true });
        await cp(src, dest, { recursive: true, filter: (s) => !SKIPPED.has(path.basename(s)) });
    }
    for (const entry of variant.remove ?? []) {
        await rm(path.join(workspaceDir, entry), { recursive: true, force: true });
    }
    return entries;
}

/**
 * Copies a variant's `sdkKnowledge` folder into the installed mods SDK (`SDK_KNOWLEDGE_DIR`), as a version of the SDK
 * that ships the knowledge would have it, and writes the API index next to it with the variant's generator, as the SDK
 * would for its mods-api. To be called after `node_modules` is in place. Returns the files copied, or null.
 */
export async function applySdkKnowledge(variant: KnowledgeVariant, workspaceDir: string, env: NodeJS.ProcessEnv): Promise<number | null> {
    if (!variant.sdkKnowledge) {
        return null;
    }
    const src = path.join(variant.dir, variant.sdkKnowledge);
    const sdk = path.join(workspaceDir, "node_modules", "@spotfire", "mods-sdk");
    if (!(await exists(sdk))) {
        throw new Error(`variant ${variant.name}: sdkKnowledge needs @spotfire/mods-sdk in node_modules`);
    }
    const dest = path.join(workspaceDir, SDK_KNOWLEDGE_DIR);
    await rm(dest, { recursive: true, force: true });
    await cp(src, dest, { recursive: true, filter: (s) => !SKIPPED.has(path.basename(s)) });
    const generator = path.join(dest, "spotfire-api", "generate-index.mjs");
    if (await exists(generator)) {
        const r = await runProcess(process.execPath, [generator], { cwd: workspaceDir, env, timeoutMs: 120_000 });
        if (r.exitCode !== 0) {
            throw new Error(`variant ${variant.name}: the SDK knowledge's API index generator failed: ${tail(r.stderr || r.stdout, 800)}`);
        }
    }
    return (await listFiles(dest, () => false)).length;
}

/**
 * The files an npm script runs with `node <file>` that are missing from the workspace, following `npm run <name>`
 * into the other scripts. A variant that removes `docs/` removes the starter's API index generator, which its
 * postinstall runs.
 */
export async function missingScriptFiles(
    scripts: Record<string, string>,
    name: string,
    workspaceDir: string,
    seen = new Set<string>()
): Promise<string[]> {
    if (seen.has(name) || scripts[name] === undefined) {
        return [];
    }
    seen.add(name);
    const command = scripts[name]!;
    const missing: string[] = [];
    for (const m of command.matchAll(/\bnode\s+("[^"]+"|\S+)/g)) {
        const file = m[1]!.replace(/^"|"$/g, "");
        if (!(await exists(path.join(workspaceDir, file)))) {
            missing.push(file);
        }
    }
    for (const m of command.matchAll(/\bnpm\s+run(?:-script)?\s+(\S+)/g)) {
        missing.push(...(await missingScriptFiles(scripts, m[1]!, workspaceDir, seen)));
    }
    return missing;
}

/**
 * Points the workspace's MCP configurations at the proxy so an agent that reads them sees the same server
 * it is connected to. The authorization header is removed: the proxy adds the token.
 */
export async function rewriteMcpConfigs(workspaceDir: string, upstreamUrl: string, proxyUrl: string): Promise<string[]> {
    const rewritten: string[] = [];
    for (const [file, key] of [
        [".vscode/mcp.json", "servers"],
        [".mcp.json", "mcpServers"]
    ] as const) {
        const full = path.join(workspaceDir, file);
        if (!(await exists(full))) {
            continue;
        }
        let config: Record<string, unknown>;
        try {
            config = JSON.parse(await readFile(full, "utf8"));
        } catch (e) {
            throw new Error(`${file} is not plain JSON, cannot point it at the proxy: ${(e as Error).message}`);
        }
        const servers = (config[key] ?? {}) as Record<string, Record<string, unknown>>;
        let changed = false;
        for (const [name, server] of Object.entries(servers)) {
            // A stdio server (the relay's attach adapter) is not the HTTP server the proxy stands in for.
            if (server.url === undefined && (server.type === "stdio" || server.command !== undefined)) {
                continue;
            }
            if (name === "spotfire" || sameUrl(server.url, upstreamUrl)) {
                server.url = proxyUrl;
                const headers = server.headers as Record<string, unknown> | undefined;
                if (headers) {
                    for (const h of Object.keys(headers)) {
                        if (h.toLowerCase() === "authorization") {
                            delete headers[h];
                        }
                    }
                }
                changed = true;
            }
        }
        if (changed) {
            await writeFile(full, JSON.stringify(config, null, 4) + "\n");
            rewritten.push(file);
        }
    }
    return rewritten;
}

/** Regenerated in each workspace, so they don't identify the snapshot. */
const SNAPSHOT_GENERATED = ["build/", "env.d.ts", "docs/spotfire-api/index/"];

/** Identifies the starting snapshot; it is regenerated from the template, so it can change between runs. */
export async function hashSnapshot(snapshotDir: string): Promise<string> {
    const files: Record<string, string> = {};
    for (const rel of await listFiles(snapshotDir, (n) => SKIPPED.has(n) || n === "vendor")) {
        if (!SNAPSHOT_GENERATED.some((g) => (g.endsWith("/") ? rel.startsWith(g) : rel === g))) {
            files[rel] = await sha256File(path.join(snapshotDir, rel));
        }
    }
    return aggregateHash(files);
}

export async function fingerprintWorkspace(workspaceDir: string): Promise<Fingerprint> {
    const files: Record<string, string> = {};
    for (const root of AGENT_VISIBLE_ROOTS) {
        const full = path.join(workspaceDir, root);
        if (!(await exists(full))) {
            continue;
        }
        if ((await stat(full)).isDirectory()) {
            for (const rel of await listFiles(full, (n) => SKIPPED.has(n))) {
                files[`${root}/${rel}`] = await sha256File(path.join(full, rel));
            }
        } else {
            files[root] = await sha256File(full);
        }
    }
    return { files, aggregate: aggregateHash(files) };
}

/** Generated or bulky paths that say nothing about the agent's work. */
const FINAL_FILES_SKIPPED = ["build/", "env.d.ts", "docs/spotfire-api/index/", "node_modules/"];
const FINAL_FILE_MAX_BYTES = 512 * 1024;

/**
 * Copies the final version of each added or modified file (from `gitDiff`'s name-status lines), and always
 * `mod-manifest.json`, to `destDir`, so the code can be graded after the workspace is deleted.
 * Generated files, binary files and files over 512 KB are left out. Returns the copied POSIX paths.
 */
export async function saveFinalFiles(workspaceDir: string, nameStatus: string[], destDir: string): Promise<string[]> {
    const paths = new Set<string>();
    for (const line of nameStatus) {
        const parts = line.split("\t");
        if (parts.length >= 2 && !parts[0]!.startsWith("D")) {
            paths.add(parts[parts.length - 1]!);
        }
    }
    paths.add("mod-manifest.json");
    const copied: string[] = [];
    for (const rel of [...paths].sort()) {
        if (FINAL_FILES_SKIPPED.some((s) => (s.endsWith("/") ? rel.startsWith(s) : rel === s))) {
            continue;
        }
        const src = path.join(workspaceDir, rel);
        if (!(await exists(src)) || !(await stat(src)).isFile() || (await stat(src)).size > FINAL_FILE_MAX_BYTES) {
            continue;
        }
        const content = await readFile(src);
        if (content.includes(0)) {
            continue;
        }
        const dest = path.join(destDir, rel);
        await mkdir(path.dirname(dest), { recursive: true });
        await writeFile(dest, content);
        copied.push(rel);
    }
    return copied;
}

const GIT_IDENTITY = ["-c", "user.name=mods-eval", "-c", "user.email=mods-eval@localhost", "-c", "commit.gpgsign=false"];

export async function gitBaseline(workspaceDir: string, env: NodeJS.ProcessEnv): Promise<void> {
    await git(workspaceDir, env, ["init", "-q"]);
    await writeFile(path.join(workspaceDir, ".git", "info", "exclude"), "node_modules/\n");
    await git(workspaceDir, env, ["add", "-A"]);
    await git(workspaceDir, env, [...GIT_IDENTITY, "commit", "-q", "--allow-empty", "--no-verify", "-m", "baseline"]);
    await git(workspaceDir, env, ["tag", "mods-eval-baseline"]);
}

/** Puts the workspace back to the baseline commit: the agent's changes and new files go (ignored files stay). */
export async function gitResetToBaseline(workspaceDir: string, env: NodeJS.ProcessEnv): Promise<void> {
    await git(workspaceDir, env, ["reset", "-q", "--hard", "mods-eval-baseline"]);
    await git(workspaceDir, env, ["clean", "-fdq"]);
}

/** Writes the agent's changes against the baseline, including new files, to `patchFile`. Returns name-status lines. */
export async function gitDiff(workspaceDir: string, env: NodeJS.ProcessEnv, patchFile: string): Promise<string[]> {
    await git(workspaceDir, env, ["add", "-A"]);
    await git(workspaceDir, env, ["diff", "--cached", "--binary", "mods-eval-baseline"], patchFile);
    const names = await git(workspaceDir, env, ["diff", "--cached", "--name-status", "mods-eval-baseline"]);
    return names.split(/\r?\n/).filter(Boolean);
}

async function git(cwd: string, env: NodeJS.ProcessEnv, args: string[], stdoutFile?: string): Promise<string> {
    const result = await runProcess("git", args, { cwd, env, timeoutMs: 120_000, stdoutFile });
    if (result.exitCode !== 0) {
        throw new Error(`git ${args.join(" ")} failed: ${tail(result.stderr || result.spawnError || "", 1000)}`);
    }
    return result.stdout;
}

function sameUrl(a: unknown, b: string): boolean {
    if (typeof a !== "string") {
        return false;
    }
    try {
        return new URL(a).href === new URL(b).href;
    } catch {
        return false;
    }
}
