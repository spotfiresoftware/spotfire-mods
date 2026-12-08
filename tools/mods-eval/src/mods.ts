/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import YAML from "yaml";
import { exists, isInside } from "./fsUtil.js";
import type { EvalReport, RunMetadata } from "./types.js";

interface Manifest {
    id?: string;
    name?: string;
    icon?: string;
    files?: string[];
    scripts?: { file?: string }[];
    readOnlyScripts?: { file?: string }[];
    [key: string]: unknown;
}

export interface KeptModInfo {
    kept: string | null;
    missing: string[];
}

function relativeModPath(value: string): string {
    return value.replaceAll("\\", "/").replace(/^\/+/, "");
}

async function copyOne(workspaceDir: string, destDir: string, value: string, missing: string[]): Promise<void> {
    const rel = relativeModPath(value);
    const source = path.resolve(workspaceDir, rel);
    if (!isInside(source, workspaceDir) || !(await exists(source)) || !(await stat(source)).isFile()) {
        missing.push(rel);
        return;
    }
    const dest = path.join(destDir, rel);
    await mkdir(path.dirname(dest), { recursive: true });
    await cp(source, dest);
}

/** Copies the loadable parts of a built mod before its temporary workspace is removed. */
export async function keepMod(workspaceDir: string, destDir: string): Promise<KeptModInfo> {
    const manifestPath = path.join(workspaceDir, "mod-manifest.json");
    const missing: string[] = [];
    await mkdir(destDir, { recursive: true });
    let manifest: Manifest;
    if (!(await exists(manifestPath))) {
        missing.push("mod-manifest.json");
        await writeFile(path.join(destDir, "MISSING.txt"), missing.join("\n") + "\n");
        return { kept: null, missing };
    }
    await cp(manifestPath, path.join(destDir, "mod-manifest.json"));
    try {
        manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Manifest;
    } catch {
        missing.push("mod-manifest.json (invalid JSON)");
        await writeFile(path.join(destDir, "MISSING.txt"), missing.join("\n") + "\n");
        return { kept: "mod", missing };
    }
    const files = new Set<string>();
    for (const script of [...(manifest.scripts ?? []), ...(manifest.readOnlyScripts ?? [])]) {
        if (typeof script.file === "string") {
            files.add(script.file);
            files.add(`${script.file}.map`);
        }
    }
    for (const file of manifest.files ?? []) {
        if (typeof file === "string") files.add(file);
    }
    if (typeof manifest.icon === "string") files.add(manifest.icon);
    for (const file of files) {
        const before = missing.length;
        await copyOne(workspaceDir, destDir, file, missing);
        if (missing.length > before && file.endsWith(".map")) {
            // Source maps are optional; do not report an absent adjacent map as a broken mod.
            missing.pop();
        }
    }
    if (missing.length > 0) {
        await writeFile(path.join(destDir, "MISSING.txt"), [...new Set(missing)].sort().join("\n") + "\n");
    }
    return { kept: "mod", missing: [...new Set(missing)] };
}

export function sanitizePart(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "mod";
}

export function uniqueModIdentity(variant: string, task: string, trial: number): { id: string; name: string } {
    return {
        id: `starter-${sanitizePart(variant)}-${sanitizePart(task)}-t${trial}`,
        name: `${task} (${variant} #${trial})`
    };
}

export function runIdParts(runId: string): { variant: string; task: string; trial: number } {
    const parts = runId.replaceAll("\\", "/").split("/");
    if (parts.length !== 3 || !parts[0] || !parts[1] || !/^trial-[1-9][0-9]*$/.test(parts[2]!)) {
        throw new Error(`run_id must be <variant>/<task>/trial-<n>, got ${runId}`);
    }
    if (parts.some((p) => p === "." || p === ".." || p.includes("\0"))) {
        throw new Error(`invalid run_id ${runId}`);
    }
    return { variant: parts[0]!, task: parts[1]!, trial: Number(parts[2]!.slice(6)) };
}

export async function rewriteManifest(file: string, identity: { id: string; name: string }): Promise<void> {
    const manifest = JSON.parse(await readFile(file, "utf8")) as Manifest;
    manifest.id = identity.id;
    manifest.name = identity.name;
    await writeFile(file, JSON.stringify(manifest, null, 2) + "\n");
}

export async function readRunPrompt(experimentDir: string, meta: RunMetadata): Promise<string | null> {
    const candidates = [
        meta.taskFile,
        path.join(experimentDir, "inputs", "tasks", `${meta.taskId}${path.extname(meta.taskFile)}`),
        path.join(experimentDir, "inputs", "tasks", `${meta.taskId}.yaml`),
        path.join(experimentDir, "inputs", "tasks", `${meta.taskId}.yml`),
        path.join(experimentDir, "inputs", "tasks", `${meta.taskId}.json`)
    ];
    for (const file of candidates) {
        if (!(await exists(file))) continue;
        try {
            const parsed = YAML.parse(await readFile(file, "utf8")) as { prompt?: unknown };
            if (typeof parsed?.prompt === "string") return parsed.prompt;
        } catch {
            // A prompt is helpful output only; a malformed task must not prevent serving a mod.
        }
    }
    return null;
}

export interface KeptRun {
    folder: string;
    runId: string;
    manifest: Manifest;
    prompt: string | null;
}

export async function keepRun(experimentDir: string, id: string, toDir: string): Promise<KeptRun> {
    const parts = runIdParts(id);
    const runDir = path.resolve(experimentDir, parts.variant, parts.task, `trial-${parts.trial}`);
    const root = path.resolve(experimentDir);
    if (!isInside(runDir, root)) throw new Error(`run_id is outside experiment: ${id}`);
    const modDir = path.join(runDir, "mod");
    if (!(await exists(modDir))) throw new Error(`${id}: no kept mod (${modDir})`);
    const meta = JSON.parse(await readFile(path.join(runDir, "run.json"), "utf8")) as RunMetadata;
    const report = JSON.parse(await readFile(path.join(runDir, "report.json"), "utf8")) as EvalReport;
    const experiment = path.basename(root);
    const folder = path.join(path.resolve(toDir), experiment, `${parts.variant}--${parts.task}--t${parts.trial}`);
    await mkdir(path.dirname(folder), { recursive: true });
    await cp(modDir, folder, { recursive: true });
    const manifestFile = path.join(folder, "mod-manifest.json");
    const identity = uniqueModIdentity(parts.variant, parts.task, parts.trial);
    if (await exists(manifestFile)) await rewriteManifest(manifestFile, identity);
    const judgmentFile = path.join(runDir, "judge.json");
    const judgment = (await exists(judgmentFile)) ? (JSON.parse(await readFile(judgmentFile, "utf8")) as { outcome?: string; criteria?: { id: string; verdict: string }[] }) : null;
    const prompt = await readRunPrompt(root, meta);
    const failed = judgment?.criteria?.filter((c) => c.verdict === "fail").map((c) => c.id) ?? [];
    const lines = [
        `# ${meta.taskId}`,
        "",
        `- Task id: ${meta.taskId}`,
        `- Variant: ${parts.variant}`,
        `- Trial: ${parts.trial}`,
        `- Outcome: ${report.outcome}`,
        `- Judge verdict: ${judgment?.outcome ?? "not judged"}`,
        `- Failed criteria: ${failed.length > 0 ? failed.join(", ") : "none"}`,
        "",
        "## Prompt",
        "",
        prompt ?? "(prompt unavailable)",
        "",
        "## Try it",
        "",
        "```sh",
        `npx mods-eval serve --dir ${folder}`,
        "```",
        ""
    ];
    await writeFile(path.join(folder, "README.md"), lines.join("\n"));
    const manifest = JSON.parse(await readFile(manifestFile, "utf8")) as Manifest;
    return { folder, runId: id, manifest, prompt };
}

const CONTENT_TYPES: Record<string, string> = {
    ".json": "application/json; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".svg": "image/svg+xml",
    ".map": "application/json; charset=utf-8",
    ".txt": "text/plain; charset=utf-8"
};

export interface ModServer {
    url: string;
    manifest: Manifest;
    server: http.Server;
    stop(): Promise<void>;
}

export async function serveModDirectory(
    directory: string,
    options: { port: number; identity?: { id: string; name: string } }
): Promise<ModServer> {
    const root = path.resolve(directory);
    const manifestFile = path.join(root, "mod-manifest.json");
    if (!(await exists(manifestFile))) throw new Error(`${directory}: mod-manifest.json not found`);
    const manifest = JSON.parse(await readFile(manifestFile, "utf8")) as Manifest;
    const servedManifest = options.identity ? { ...manifest, ...options.identity } : manifest;
    const server = http.createServer(async (req, res) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        const pathname = decodeURIComponent((req.url ?? "/").split("?", 1)[0]!);
        const rel = pathname.replace(/^\/+/, "") || "mod-manifest.json";
        const file = path.resolve(root, rel);
        if (!isInside(file, root)) {
            res.writeHead(403).end();
            return;
        }
        try {
            if (rel === "mod-manifest.json") {
                const body = JSON.stringify(servedManifest, null, 2) + "\n";
                res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(body);
                return;
            }
            const body = await readFile(file);
            res.writeHead(200, { "Content-Type": CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream" }).end(body);
        } catch {
            res.writeHead(404).end("Not found");
        }
    });
    await new Promise<void>((resolve, reject) => {
        const onError = (error: NodeJS.ErrnoException) => {
            server.removeListener("listening", onListen);
            reject(error.code === "EADDRINUSE" ? new Error(`port ${options.port} is already in use`) : error);
        };
        const onListen = () => {
            server.removeListener("error", onError);
            resolve();
        };
        server.once("error", onError);
        server.once("listening", onListen);
        server.listen(options.port, "127.0.0.1");
    });
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : options.port;
    return {
        url: `http://127.0.0.1:${port}/`,
        manifest: servedManifest,
        server,
        stop: () => new Promise<void>((resolve) => server.close(() => resolve()))
    };
}

export async function readKeptPrompt(folder: string): Promise<string | null> {
    const readme = path.join(folder, "README.md");
    if (!(await exists(readme))) return null;
    const text = await readFile(readme, "utf8");
    const match = text.match(/## Prompt\s+([\s\S]*?)(?:\s+## |$)/);
    return match?.[1]?.trim() || null;
}
