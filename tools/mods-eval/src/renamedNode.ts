/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// On Windows, `mods-eval run` runs under a copy of node.exe named mods-eval-node.exe. An agent that stops its dev
// server with `taskkill /F /IM node.exe` (or `Stop-Process -Name node`) would otherwise stop the harness too, and
// with it the MCP proxy and the whole experiment. A copy of the executable under another name is not matched.
import { spawn } from "node:child_process";
import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { harnessRoot } from "./paths.js";

export const RENAMED_NODE_ENV = "MODS_EVAL_RENAMED_NODE";
export const RENAMED_NODE_FILE = "mods-eval-node.exe";

/**
 * Keeps the harness running when its output is closed. A name-based kill can stop the processes that started it
 * (npx, the parent node.exe), and the shell then stops reading; an unhandled EPIPE would end the experiment.
 */
export function ignoreClosedOutput(): void {
    for (const stream of [process.stdout, process.stderr]) {
        stream.on("error", (e: NodeJS.ErrnoException) => {
            if (e.code !== "EPIPE" && e.code !== "EOF") {
                throw e;
            }
        });
    }
}

/** Where the renamed copy goes, or null when this process does not need one. */
export function renamedNodeTarget(
    execPath: string,
    platform: NodeJS.Platform,
    env: NodeJS.ProcessEnv,
    binDir = path.join(harnessRoot, ".cache", "bin")
): string | null {
    if (platform !== "win32" || env[RENAMED_NODE_ENV] || path.basename(execPath).toLowerCase() !== "node.exe") {
        return null;
    }
    return path.join(binDir, RENAMED_NODE_FILE);
}

/** Copies node.exe to `target` unless an identical-looking copy is there already. */
async function ensureCopy(execPath: string, target: string): Promise<void> {
    const [source, existing] = await Promise.all([stat(execPath), stat(target).catch(() => null)]);
    if (existing && existing.size === source.size && existing.mtimeMs >= source.mtimeMs) {
        return;
    }
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(execPath, target);
}

/**
 * Runs this CLI again under the renamed node and returns its exit code, or null when this process already is the
 * renamed one (or none is needed) and should go on.
 *
 * The child is detached: Node puts the children it spawns on Windows in a job object that ends them when the parent
 * ends, and a name-based kill ends this parent. Detached, the child has no console, so its output is piped through
 * this process, and Ctrl+C is passed on over the IPC channel (see `followParentInterrupts`).
 */
export async function reexecUnderRenamedNode(argv: string[]): Promise<number | null> {
    const target = renamedNodeTarget(process.execPath, process.platform, process.env);
    if (!target || !process.argv[1]) {
        return null;
    }
    try {
        await ensureCopy(process.execPath, target);
    } catch (e) {
        console.error(`warning: running under node.exe; could not copy it to ${target}: ${(e as Error).message}`);
        return null;
    }
    const child = spawn(target, [...process.execArgv, process.argv[1]!, ...argv], {
        stdio: ["ignore", "pipe", "pipe", "ipc"],
        detached: true,
        windowsHide: true,
        env: { ...process.env, [RENAMED_NODE_ENV]: "1" }
    });
    child.stdout!.pipe(process.stdout);
    child.stderr!.pipe(process.stderr);
    const forward = () => {
        if (child.connected) {
            child.send("SIGINT");
        }
    };
    process.on("SIGINT", forward);
    try {
        return await new Promise<number>((resolve) => {
            child.on("error", (e) => {
                console.error(`could not start ${target}: ${e.message}`);
                resolve(2);
            });
            child.on("exit", (code, signal) => resolve(code ?? (signal ? 130 : 2)));
        });
    } finally {
        process.off("SIGINT", forward);
    }
}

/** In the renamed child: treats Ctrl+C passed on by the parent as its own, without the channel keeping it alive. */
export function followParentInterrupts(): void {
    if (!process.send || !process.env[RENAMED_NODE_ENV]) {
        return;
    }
    process.on("message", (m) => {
        if (m === "SIGINT") {
            process.emit("SIGINT");
        }
    });
    (process.channel as { unref?: () => void } | undefined)?.unref?.();
}
