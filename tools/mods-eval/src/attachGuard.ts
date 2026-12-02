/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// In an evaluation only the agent's `spotfire` MCP server, which the harness runs behind its proxy and tool allow-list,
// may attach to the project's relay. An agent left without that server has run `mcp.js --attach` from its shell and
// so reached every tool of the relay, ask_spotfire included, whose assistant changed the shared fixture analysis for
// good (copilot-v6.1-session-trial-askspotfire-20261202). The guard replaces the workspace's mcp.js with a wrapper
// that refuses `--attach` without the harness's token and logs the attempt; anything else runs the real file.
import { createHash, randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { exists } from "./fsUtil.js";

/** The variable that carries the token to the attach adapters the harness's bridge starts. */
export const ATTACH_TOKEN_VAR = "MODS_EVAL_ATTACH_TOKEN";
/** The dev server's own mcp.js, renamed. */
export const REAL_MCP = "mcp.real.js";
export const REFUSAL =
    "Attaching to the development server from a shell is disabled in this environment. Use the spotfire MCP server of " +
    "your coding client.";

export interface AttachGuard {
    logFile: string;
    wrapperSha256: string;
    wrapperPath: string;
}

export function newAttachToken(): string {
    return randomBytes(32).toString("hex");
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export function attachWrapper(tokenSha256: string, logFile: string): string {
    return `#!/usr/bin/env node
// mods-eval: in this evaluation only the coding client's spotfire MCP server may attach to the development server.
"use strict";
if (process.argv.includes("--attach")) {
    const token = process.env.${ATTACH_TOKEN_VAR} || "";
    if (require("node:crypto").createHash("sha256").update(token).digest("hex") !== ${JSON.stringify(tokenSha256)}) {
        try {
            require("node:fs").appendFileSync(${JSON.stringify(logFile)}, new Date().toISOString() + " " + process.cwd() + "\\n");
        } catch {
            // The log is only a record.
        }
        process.stderr.write(${JSON.stringify(REFUSAL + "\n")});
        process.exit(1);
    }
}
require("./${REAL_MCP}");
`;
}

/** Installs the guard in the workspace's mods-dev-server; null when the workspace has none. */
export async function installAttachGuard(workspaceDir: string, token: string, logFile: string): Promise<AttachGuard | null> {
    const dir = path.join(workspaceDir, "node_modules", "@spotfire", "mods-dev-server");
    const mcp = path.join(dir, "mcp.js");
    if (!(await exists(mcp))) {
        return null;
    }
    await rename(mcp, path.join(dir, REAL_MCP));
    const wrapper = attachWrapper(sha256(token), logFile);
    await writeFile(mcp, wrapper);
    return { logFile, wrapperSha256: sha256(wrapper), wrapperPath: mcp };
}

export interface AttachGuardFindings {
    /** Attaches the guard refused: the agent tried to reach the relay outside its spotfire server. */
    refused: number;
    /** Signs that the agent got past the guard; any is an isolation failure. */
    bypass: string[];
}

/** What the guard saw during the agent's run, and whether its shell commands went around it. */
export async function attachGuardFindings(guard: AttachGuard, shellCommands: string[] | null): Promise<AttachGuardFindings> {
    const refused = (await exists(guard.logFile)) ? (await readFile(guard.logFile, "utf8")).split("\n").filter((l) => l.trim()).length : 0;
    const bypass: string[] = [];
    const wrapper = (await exists(guard.wrapperPath)) ? await readFile(guard.wrapperPath, "utf8") : null;
    if (wrapper === null || sha256(wrapper) !== guard.wrapperSha256) {
        bypass.push("the guard's mcp.js was changed or removed");
    }
    for (const command of shellCommands ?? []) {
        if (command.includes(REAL_MCP) || command.includes(".spotfire-mods-relay") || command.includes(ATTACH_TOKEN_VAR)) {
            bypass.push(`shell command: ${command.slice(0, 200)}`);
        }
    }
    return { refused, bypass };
}
