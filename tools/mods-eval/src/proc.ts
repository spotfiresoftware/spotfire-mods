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
    /** Leaves stdin open for `onStart`'s caller to write to and end (e.g. a conversation); `input` is ignored. */
    keepStdinOpen?: boolean;
    /** Called once the process has started. */
    onStart?: (child: ChildProcess) => void;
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

const started = new Set<ChildProcess>();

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
    killPid(child.pid);
}

/** Kills every process started through this module that is still running, e.g. on Ctrl+C. */
export function killAllStarted(): void {
    for (const child of started) {
        killTree(child);
    }
}

/**
 * Kills the processes whose command line contains `dir`, e.g. a dev server the agent started in the background,
 * which outlives the agent. Returns their command lines.
 */
export function killProcessesUsing(dir: string): string[] {
    const found = processesUsing(dir);
    for (const p of found) {
        killPid(p.pid);
    }
    return found.map((p) => p.commandLine);
}

function processesUsing(dir: string): { pid: number; commandLine: string }[] {
    const forms = [dir, dir.replaceAll("\\", "/")];
    const drive = /^([A-Za-z]):[\\/](.*)$/.exec(dir);
    if (drive) {
        // Git Bash spells C:\x as /c/x.
        forms.push(`/${drive[1]!.toLowerCase()}/${drive[2]!.replaceAll("\\", "/")}`);
    }
    let lines: string[];
    if (process.platform === "win32") {
        const script =
            "Get-CimInstance Win32_Process | ForEach-Object { if ($_.CommandLine) { " +
            '"$($_.ProcessId)`t$($_.CommandLine -replace "[`r`n]", " ")" } }';
        const encoded = Buffer.from(script, "utf16le").toString("base64");
        const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
            encoding: "utf8",
            windowsHide: true,
            timeout: 60_000,
            maxBuffer: 64 * 1024 * 1024
        });
        lines = (r.stdout ?? "").split(/\r?\n/);
    } else {
        const r = spawnSync("ps", ["-eo", "pid=,args="], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
        lines = (r.stdout ?? "").split("\n").map((l) => l.trim().replace(/\s+/, "\t"));
    }
    const ignoreCase = process.platform === "win32";
    const needles = forms.map((f) => (ignoreCase ? f.toLowerCase() : f));
    const result: { pid: number; commandLine: string }[] = [];
    for (const line of lines) {
        const tab = line.indexOf("\t");
        const pid = Number(line.slice(0, tab));
        const commandLine = line.slice(tab + 1);
        const haystack = ignoreCase ? commandLine.toLowerCase() : commandLine;
        if (tab > 0 && Number.isInteger(pid) && pid !== process.pid && needles.some((n) => haystack.includes(n))) {
            result.push({ pid, commandLine });
        }
    }
    return result;
}

/** Kills a process and its children. */
export function killPid(pid: number): void {
    if (process.platform === "win32") {
        spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    } else {
        try {
            process.kill(-pid, "SIGKILL");
        } catch {
            try {
                process.kill(pid, "SIGKILL");
            } catch {
                // Already gone.
            }
        }
    }
}

function spawnChild(command: string, args: string[], shell: boolean, opts: ProcOptions): ChildProcess {
    const child = spawn(command, args, {
        cwd: opts.cwd,
        env: opts.env ?? process.env,
        shell,
        windowsHide: true,
        // A process group on POSIX so killTree can stop grandchildren.
        detached: process.platform !== "win32",
        stdio: ["pipe", "pipe", "pipe"]
    });
    started.add(child);
    child.once("exit", () => started.delete(child));
    child.once("error", () => {
        if (child.pid === undefined) {
            started.delete(child);
        }
    });
    return child;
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
        if (opts.keepStdinOpen) {
            // The caller writes to stdin and ends it.
        } else if (opts.input !== undefined) {
            child.stdin?.end(opts.input);
        } else {
            child.stdin?.end();
        }
        opts.onStart?.(child);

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
