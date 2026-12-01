#!/usr/bin/env node
/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Claude Code's `apiKeyHelper` in a gateway login (src/agents/claudeCode.ts, gatewayLogin): runs the gateway's own
// token helper (MODS_EVAL_API_KEY_HELPER, e.g. `C:/Users/me/.local/share/csg-auth/csg-auth.exe token`) with the user's
// real home folders (MODS_EVAL_API_KEY_HELPER_ENV), since the run's sealed home hides the helper's sign-in. Prints
// the token on stdout, as Claude Code expects; the helper's messages (e.g. a sign-in link) go to stderr.
import { spawnSync } from "node:child_process";

const command = process.env.MODS_EVAL_API_KEY_HELPER;
if (!command) {
    console.error("MODS_EVAL_API_KEY_HELPER is not set");
    process.exit(2);
}
const env = { ...process.env, ...JSON.parse(process.env.MODS_EVAL_API_KEY_HELPER_ENV ?? "{}") };
for (const name of ["XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"]) {
    delete env[name];
}
const r = spawnSync(command, { shell: true, env, encoding: "utf8", windowsHide: true, timeout: 120_000 });
if (r.stderr) {
    process.stderr.write(r.stderr);
}
if (r.status !== 0 || !r.stdout?.trim()) {
    console.error(`the token helper failed (exit ${r.status ?? r.error?.message}); sign in again with it, e.g. csg-auth login`);
    process.exit(1);
}
process.stdout.write(r.stdout.trim());
