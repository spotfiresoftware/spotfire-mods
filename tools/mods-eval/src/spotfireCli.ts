/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// The harness's own way into live Spotfire Analyst: spotfire-cli (sf-engr-dxp, non-Official builds), which talks to
// the running client over a named pipe of the current user. The harness reads the fixture tables and pairs each run's
// relay through it; the agent reaches Spotfire only through the relay.
import { execFile } from "node:child_process";

/** spotfire-cli.exe: SPOTFIRE_CLI, or spotfire-cli on the PATH. */
export const DEFAULT_SPOTFIRE_CLI = process.env.SPOTFIRE_CLI || "spotfire-cli";
/** The Spotfire Analyst client to use when several run (spotfire-cli --pid): SPOTFIRE_PID, else the only one. */
export const DEFAULT_SPOTFIRE_PID = process.env.SPOTFIRE_PID || null;

export interface CliResult {
    /** 0 success, 1 a tool error or no client, 2 a usage error. */
    exitCode: number;
    stdout: string;
    stderr: string;
}

/** A tool result shaped like an MCP tools/call result, so that `toolJson` reads it. */
export interface CliToolResult {
    content: { type: "text"; text: string }[];
    isError: boolean;
}

export class SpotfireCli {
    constructor(
        readonly exe: string = DEFAULT_SPOTFIRE_CLI,
        private readonly timeoutMs = 180_000,
        readonly pid: string | null = DEFAULT_SPOTFIRE_PID
    ) {}

    /** Runs spotfire-cli with `args`, writing `stdin` to it; rejects only when it cannot be started or times out. */
    run(args: string[], stdin?: string, timeoutMs = this.timeoutMs): Promise<CliResult> {
        if (this.pid && args[0] !== "status") {
            args = [...args, "--pid", this.pid];
        }
        return new Promise((resolve, reject) => {
            const child = execFile(
                this.exe,
                args,
                { timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024, encoding: "utf8" },
                (error, stdout, stderr) => {
                    const code = (error as { code?: unknown } | null)?.code;
                    if (error && typeof code !== "number") {
                        reject(
                            new Error(
                                (error as { killed?: boolean }).killed
                                    ? `${this.exe} ${args[0]} did not finish within ${timeoutMs / 1000}s`
                                    : `cannot run ${this.exe}: ${error.message}. Set SPOTFIRE_CLI, or pass ` +
                                          `--spotfire-cli, to build/net48/DXPClient/spotfire-cli.exe of sf-engr-dxp.`
                            )
                        );
                        return;
                    }
                    resolve({ exitCode: typeof code === "number" ? code : 0, stdout, stderr });
                }
            );
            child.stdin?.end(stdin ?? "");
        });
    }

    /** The version of the Spotfire Analyst that answers, from its window title, e.g. `15.3.0`; throws when none does. */
    async version(): Promise<string> {
        const status = await this.run(["status"]);
        const ready = status.stdout
            .split(/\r?\n/)
            .filter((line) => line.split("\t").length >= 4 && (!this.pid || line.split("\t")[0] === this.pid));
        if (ready.length === 0) {
            throw new Error(
                this.pid
                    ? `Spotfire Analyst ${this.pid} (SPOTFIRE_PID) does not answer spotfire-cli`
                    : (status.stderr || status.stdout).trim() || "no Spotfire Analyst answers spotfire-cli"
            );
        }
        return /\((\d+(?:\.\d+)+)[^()]*\)\s*$/.exec(ready[0]!.split("\t")[2]!)?.[1] ?? "";
    }

    /** The names of the tools spotfire-cli offers. */
    async listTools(): Promise<string[]> {
        const result = await this.run(["tools"]);
        if (result.exitCode !== 0) {
            throw new Error((result.stderr || result.stdout).trim());
        }
        const tools = result.stdout.split(/\r?\n# Tools\r?\n/)[1] ?? "";
        return [...tools.matchAll(/^## (\S+)\s*$/gm)].map((m) => m[1]!);
    }

    /** Calls a tool; a tool that fails is an `isError` result, a client that does not answer throws. */
    async callTool(name: string, args: Record<string, unknown>, timeoutMs?: number): Promise<CliToolResult> {
        const result = await this.run(["call", name, "-"], JSON.stringify(args), timeoutMs);
        if (result.exitCode === 2 || (result.exitCode !== 0 && !result.stdout)) {
            throw new Error((result.stderr || result.stdout).trim());
        }
        return { content: [{ type: "text", text: result.stdout }], isError: result.exitCode !== 0 };
    }

    /**
     * Pairs the analysis open in Spotfire with a relay, as pasting its private connection URL into the Mods
     * development panel does. It only pairs: the agent loads the mod with connect_mod. Throws with Spotfire's reason.
     */
    async pairRelay(connectionUrl: string): Promise<void> {
        const result = await this.run(["pair-relay", connectionUrl], undefined, 90_000);
        if (result.exitCode !== 0) {
            throw new Error(
                `Spotfire did not pair with the relay: ${(result.stdout || result.stderr).trim()}` +
                    (result.exitCode === 2 ? " (spotfire-cli has no pair-relay: build sf-engr-dxp dev/AnalystMCP)" : "")
            );
        }
    }
}
