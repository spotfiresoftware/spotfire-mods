/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Checks run in the evaluated workspace by task verification commands:
//   node "{taskDir}/../checks/manifest.mjs" <check> [args]
// Checks:
//   script <id> [--read-only|--action] [--no-transaction] [--parameter <name>]...
//   script-name <id> <name>
//   skill <id> [--description-includes <text>]
//   capability <name>
//   src-excludes <regex>     fails if any file under src/ matches
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const [check, ...args] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync("mod-manifest.json", "utf8"));

/**
 * The manifest's scripts, then its read-only scripts, each with `isReadOnly`. A read-only script is listed under
 * `readOnlyScripts`; runs from before TS-88048 marked it `readOnly: true` under `scripts`, which still counts.
 */
function scriptsOf(m) {
    return [
        ...(m.scripts ?? []).map((s) => ({ ...s, isReadOnly: s.readOnly === true })),
        ...(m.readOnlyScripts ?? []).map((s) => ({ ...s, isReadOnly: true })),
    ];
}

function fail(message) {
    console.error(message);
    process.exit(1);
}

function option(name) {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
}

function script(id) {
    const s = scriptsOf(manifest).find((x) => x.id === id);
    if (!s) {
        fail(`mod-manifest.json has no script "${id}"; scripts: ${scriptsOf(manifest).map((x) => x.id).join(", ")}`);
    }
    return s;
}

switch (check) {
    case "script": {
        const s = script(args[0]);
        if (args.includes("--read-only") && !s.isReadOnly) fail(`script ${s.id} is not read-only`);
        if (args.includes("--action") && s.isReadOnly) fail(`script ${s.id} is read-only, expected an action`);
        if (args.includes("--no-transaction") && s.wrapInTransaction !== false) {
            fail(`script ${s.id} does not set "wrapInTransaction": false`);
        }
        for (let i = 0; i < args.length; i++) {
            if (args[i] === "--parameter" && !(s.parameters ?? []).some((p) => p.name === args[i + 1])) {
                fail(`script ${s.id} has no parameter "${args[i + 1]}"`);
            }
        }
        break;
    }
    case "script-name": {
        const s = script(args[0]);
        if (s.name !== args[1]) fail(`script ${s.id} is named "${s.name}", expected "${args[1]}"`);
        break;
    }
    case "skill": {
        const k = (manifest.skills ?? []).find((x) => x.id === args[0]);
        if (!k) fail(`mod-manifest.json has no skill "${args[0]}"`);
        const text = option("--description-includes");
        if (text && !k.description.toLowerCase().includes(text.toLowerCase())) {
            fail(`skill ${k.id} description does not mention "${text}"`);
        }
        break;
    }
    case "capability":
        if (!(manifest.capabilities ?? []).includes(args[0])) fail(`capability ${args[0]} is not in the manifest`);
        break;
    case "src-excludes": {
        const pattern = new RegExp(args[0]);
        const walk = (dir) =>
            readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
                e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
            );
        const hits = walk("src").filter((f) => pattern.test(readFileSync(f, "utf8")));
        if (hits.length > 0) fail(`src/ uses ${args[0]}: ${hits.join(", ")}`);
        break;
    }
    default:
        fail(`unknown check "${check}"`);
}
