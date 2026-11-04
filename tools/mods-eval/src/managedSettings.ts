/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { aggregateHash, exists, sha256, sha256File } from "./fsUtil.js";
import { runProcess } from "./proc.js";
import type { ManagedSettingsInfo } from "./types.js";

/**
 * Candidate locations of organization-managed agent configuration. The Claude Code file locations follow
 * its documentation; the registry keys and any Copilot locations are unconfirmed and should be checked
 * against the vendors' managed-settings documentation. Add more with `extraLocations`.
 */
export function defaultManagedLocations(): string[] {
    const claudeFiles = ["managed-settings.json", "managed-mcp.json", "CLAUDE.md"];
    switch (process.platform) {
        case "win32":
            return [
                ...claudeFiles.map((f) => path.join("C:\\Program Files\\ClaudeCode", f)),
                ...claudeFiles.map((f) => path.join("C:\\ProgramData\\ClaudeCode", f)),
                "HKLM\\SOFTWARE\\Policies\\ClaudeCode",
                "HKCU\\SOFTWARE\\Policies\\ClaudeCode",
                "HKLM\\SOFTWARE\\Policies\\GitHub\\Copilot",
                "HKCU\\SOFTWARE\\Policies\\GitHub\\Copilot"
            ];
        case "darwin":
            return claudeFiles.map((f) => path.join("/Library/Application Support/ClaudeCode", f));
        default:
            return claudeFiles.map((f) => path.join("/etc/claude-code", f));
    }
}

export async function detectManagedSettings(opts: {
    allowed: boolean;
    copyDir: string;
    locations?: string[];
}): Promise<ManagedSettingsInfo> {
    const locations = opts.locations ?? defaultManagedLocations();
    const found: ManagedSettingsInfo["found"] = [];
    for (const location of locations) {
        const isRegistry = /^HK(LM|CU)\\/i.test(location);
        const content = isRegistry ? await readRegistryKey(location) : null;
        if (isRegistry ? content === null : !(await exists(location))) {
            continue;
        }
        await mkdir(opts.copyDir, { recursive: true });
        const copiedTo = path.join(opts.copyDir, location.replace(/[\\/:]+/g, "_") + (isRegistry ? ".reg.txt" : ""));
        if (isRegistry) {
            await writeFile(copiedTo, content!);
            found.push({ location, sha256: sha256(content!), copiedTo });
        } else {
            await copyFile(location, copiedTo);
            found.push({ location, sha256: await sha256File(location), copiedTo });
        }
    }
    return {
        allowed: opts.allowed,
        checked: locations,
        found,
        aggregate: found.length > 0 ? aggregateHash(Object.fromEntries(found.map((f) => [f.location, f.sha256]))) : null,
        note:
            "Settings an account fetches from the vendor's server (Claude Code server-managed settings, Copilot " +
            "account policy) cannot be read here. Use a dedicated evaluation account so they stay constant."
    };
}

async function readRegistryKey(key: string): Promise<string | null> {
    if (process.platform !== "win32") {
        return null;
    }
    const result = await runProcess("reg", ["query", key, "/s"], { cwd: process.cwd(), timeoutMs: 15_000 });
    return result.exitCode === 0 ? result.stdout : null;
}
