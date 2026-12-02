/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

export interface SealedEnv {
    env: NodeJS.ProcessEnv;
    homeDir: string;
}

/** Variables the agent may inherit. Nothing here may carry instructions, settings or credentials. */
const BASE_ALLOW_LIST = [
    "PATH",
    "PATHEXT",
    "SystemRoot",
    "SystemDrive",
    "windir",
    "ComSpec",
    "OS",
    "PROCESSOR_ARCHITECTURE",
    "NUMBER_OF_PROCESSORS",
    "ProgramFiles",
    "ProgramFiles(x86)",
    "ProgramW6432",
    "CommonProgramFiles",
    "ProgramData",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LANG",
    "LC_ALL",
    "TZ",
    "TERM",
    "SHELL",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "no_proxy",
    "NODE_EXTRA_CA_CERTS",
    "SSL_CERT_FILE"
];

/** Files and folders that make agent CLIs load instructions or settings from an ancestor directory. */
const ANCESTOR_MARKERS = [
    "CLAUDE.md",
    "CLAUDE.local.md",
    "AGENTS.md",
    "GEMINI.md",
    ".claude",
    ".github",
    ".agents",
    ".mcp.json"
];

/**
 * Builds an environment with a fresh home directory and an allow-listed set of variables, so no user
 * profile configuration (instructions, skills, MCP servers, settings, git config) reaches the agent.
 */
export async function createSealedEnv(
    rootDir: string,
    opts: { passThrough?: string[]; extra?: Record<string, string> } = {}
): Promise<SealedEnv> {
    const homeDir = path.join(rootDir, "home");
    const dirs = {
        HOME: homeDir,
        USERPROFILE: homeDir,
        APPDATA: path.join(homeDir, "AppData", "Roaming"),
        LOCALAPPDATA: path.join(homeDir, "AppData", "Local"),
        XDG_CONFIG_HOME: path.join(homeDir, ".config"),
        XDG_CACHE_HOME: path.join(homeDir, ".cache"),
        XDG_DATA_HOME: path.join(homeDir, ".local", "share"),
        CLAUDE_CONFIG_DIR: path.join(homeDir, ".claude"),
        COPILOT_HOME: path.join(homeDir, ".copilot"),
        COPILOT_CACHE_HOME: path.join(homeDir, ".copilot-cache")
    };
    for (const dir of Object.values(dirs)) {
        await mkdir(dir, { recursive: true });
    }
    const emptyGitConfig = path.join(homeDir, ".gitconfig-empty");
    await writeFile(emptyGitConfig, "");

    const env: NodeJS.ProcessEnv = {};
    const seen = new Set<string>();
    for (const name of [...BASE_ALLOW_LIST, ...(opts.passThrough ?? [])]) {
        // Windows variable names are case-insensitive; one entry per name.
        const id = process.platform === "win32" ? name.toLowerCase() : name;
        const value = getEnvCaseInsensitive(name);
        if (value !== undefined && !seen.has(id)) {
            seen.add(id);
            env[name] = value;
        }
    }
    if (env.HTTP_PROXY || env.HTTPS_PROXY || env.http_proxy || env.https_proxy) {
        const noProxyKey = "NO_PROXY" in env || !("no_proxy" in env) ? "NO_PROXY" : "no_proxy";
        env[noProxyKey] = [env[noProxyKey], "127.0.0.1", "localhost"].filter(Boolean).join(",");
    }
    Object.assign(env, dirs, {
        GIT_CONFIG_GLOBAL: emptyGitConfig,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_TERMINAL_PROMPT: "0",
        // The dev server copies each pairing URL to the clipboard, which is the machine's, not the run's.
        SPOTFIRE_MODS_NO_CLIPBOARD: "1"
    });
    Object.assign(env, opts.extra ?? {});
    return { env, homeDir };
}

/** Names of the variables in an environment, for the run record. Values are never recorded. */
export function envVarNames(env: NodeJS.ProcessEnv): string[] {
    return Object.keys(env)
        .filter((k) => env[k] !== undefined)
        .sort();
}

/** Ancestor directories of `dir` that contain instruction or settings files an agent CLI would load. */
export async function findAncestorMarkers(dir: string): Promise<string[]> {
    const found: string[] = [];
    let current = path.dirname(path.resolve(dir));
    for (;;) {
        let entries: string[] = [];
        try {
            entries = await readdir(current);
        } catch {
            // Unreadable ancestors cannot be loaded by the agent either.
        }
        for (const marker of ANCESTOR_MARKERS) {
            if (entries.includes(marker)) {
                found.push(path.join(current, marker));
            }
        }
        const parent = path.dirname(current);
        if (parent === current) {
            return found;
        }
        current = parent;
    }
}

function getEnvCaseInsensitive(name: string): string | undefined {
    if (process.platform !== "win32") {
        return process.env[name];
    }
    const key = Object.keys(process.env).find((k) => k.toLowerCase() === name.toLowerCase());
    return key === undefined ? undefined : process.env[key];
}
