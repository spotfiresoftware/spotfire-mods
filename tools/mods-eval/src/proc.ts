/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createWriteStream, type WriteStream } from "node:fs";

export interface ProcOptions {
    cwd: string;
    env?: NodeJS.ProcessEnv;
    timeoutMs?: number;
    /** Full stdout is written here; only a tail is kept in memory. */
    stdoutFile?: string;
    stderrFile?: string;
    input?: string;
    /** Called with each complete stdout line while the process runs. */
    onStdoutLine?: (line: string) => void;
}

export interface ProcResult {
    exitCode: number | null;
    signal: string | null;
    timedOut: boolean;
    durationMs: number;
    stdout: string;
    stderr: string;
    /** Set when the process could not be started. */
    spawnError: string | null;
}

const MEMORY_LIMIT = 1024 * 1024;

export function runProcess(command: string, args: string[], opts: ProcOptions): Promise<ProcResult> {
    return run(spawnChild(command, args, false, opts), opts);
}

/** Runs a command line through the platform shell. Only for trusted command lines from task files. */
export function runShell(commandLine: string, opts: ProcOptions): Promise<ProcResult> {
    return run(spawnChild(commandLine, [], true, opts), opts);
}

/** Starts a long-running shell command; stop it with `killTree`. */
export function startShell(commandLine: string, opts: ProcOptions): ChildProcess {
    const child = spawnChild(commandLine, [], true, opts);
    const out = opts.stdoutFile ? createWriteStream(opts.stdoutFile) : null;
    const err = opts.stderrFile ? createWriteStream(opts.stderrFile) : null;
    child.stdout?.on("data", (d) => out?.write(d));
    child.stderr?.on("data", (d) => err?.write(d));
    child.on("close", () => {
        out?.end();
        err?.end();
    });
    return child;
}

export function killTree(child: ChildProcess): void {
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
        return;
    }
    if (process.platform === "win32") {
        spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
        try {
            process.kill(-child.pid, "SIGKILL");
        } catch {
            child.kill("SIGKILL");
        }
    }
}

function spawnChild(command: string, args: string[], shell: boolean, opts: ProcOptions): ChildProcess {
    return spawn(command, args, {
        cwd: opts.cwd,
        env: opts.env ?? process.env,
        shell,
        windowsHide: true,
        // A process group on POSIX so killTree can stop grandchildren.
        detached: process.platform !== "win32",
        stdio: ["pipe", "pipe", "pipe"]
    });
}

function run(child: ChildProcess, opts: ProcOptions): Promise<ProcResult> {
    const started = Date.now();
    return new Promise((resolve) => {
        let stdout = "";
        let stderr = "";
        let timedOut = false;
        let spawnError: string | null = null;
        const out: WriteStream | null = opts.stdoutFile ? createWriteStream(opts.stdoutFile) : null;
        const err: WriteStream | null = opts.stderrFile ? createWriteStream(opts.stderrFile) : null;

        child.stdout?.setEncoding("utf8");
        child.stderr?.setEncoding("utf8");
        let partialLine = "";
        child.stdout?.on("data", (d: string) => {
            out?.write(d);
            stdout = keepTail(stdout + d);
            if (opts.onStdoutLine) {
                const lines = (partialLine + d).split(/\r?\n/);
                partialLine = lines.pop()!;
                lines.forEach((l) => opts.onStdoutLine!(l));
            }
        });
        child.stderr?.on("data", (d: string) => {
            err?.write(d);
            stderr = keepTail(stderr + d);
        });
        let settled = false;
        const settle = (code: number | null, signal: string | null) => {
            if (settled) {
                return;
            }
            settled = true;
            if (timer) {
                clearTimeout(timer);
            }
            if (partialLine) {
                opts.onStdoutLine?.(partialLine);
            }
            const finish = () =>
                resolve({
                    exitCode: code,
                    signal,
                    timedOut,
                    durationMs: Date.now() - started,
                    stdout,
                    stderr,
                    spawnError
                });
            Promise.all([closeStream(out), closeStream(err)]).then(finish, finish);
        };

        child.on("error", (e) => {
            spawnError = e.message;
            if (child.pid === undefined) {
                settle(null, null);
            }
        });
        child.stdin?.on("error", () => {});
        if (opts.input !== undefined) {
            child.stdin?.end(opts.input);
        } else {
            child.stdin?.end();
        }

        const timer =
            opts.timeoutMs !== undefined
                ? setTimeout(() => {
                      timedOut = true;
                      killTree(child);
                  }, opts.timeoutMs)
                : null;

        child.on("close", (code, signal) => settle(code, signal));
    });
}

function keepTail(text: string): string {
    return text.length > MEMORY_LIMIT ? text.slice(text.length - MEMORY_LIMIT) : text;
}

function closeStream(stream: WriteStream | null): Promise<void> {
    return new Promise((resolve) => (stream ? stream.end(resolve) : resolve()));
}
