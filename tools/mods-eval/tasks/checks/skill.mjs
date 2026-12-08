/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Checks on a skill and the scripts it runs, run in the evaluated workspace by task verification commands:
//   node "{taskDir}/../checks/skill.mjs" <check> [args]
// Checks:
//   skill <id> [--mentions <scriptId>]... [--no-tool-names]
//   skill --added --snapshot <dir> [--mentions <scriptId>]... [--no-tool-names]
//       The skill is in the manifest, skills/<id>/SKILL.md exists and is listed in `files`. --added: the skill is the
//       single one the agent added, compared with the starting project's manifest in <dir> (pass "{snapshotDir}").
//       --mentions: SKILL.md names the script, by its manifest name or id (case and line breaks ignored); with a
//       comma-separated list ("{scripts:readOnly}"), at least one of them. --no-tool-names: no file under skills/<id>/
//       names a built-in tool of Spotfire's AI (builtin-tool-names.json).
//   added-scripts --snapshot <dir> [--read-only <n>] [--action <n>] [--ignore <id,id>]
//       The agent added exactly <n> read-only (action) scripts, or at least n with <n>+, compared with the starting
//       project's manifest in <dir>. --ignore: scripts not to count, e.g. "{assertionScripts}", the scripts the agent
//       added only to test another one.
//   scripts-only <id>...
//       The manifest has no scripts besides these, e.g. the starter's, when a skill should need no new script.
//   runs-new-action <skillId> <existingScriptId>...
//       The manifest has an action script besides the existing ones, and the skill's SKILL.md names it, by its manifest
//       name or id: the skill makes its change through a script of its own.
//   shared-util <scriptId> <scriptId>
//       Both scripts import one module under src/utils/ that is not a copy of a guide helper: the computation they
//       share is defined once.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
const here = path.dirname(fileURLToPath(import.meta.url));

// The helper files of the knowledge variants' guides (docs/spotfire-api/guides/utils/). Sharing one of them
// shares plumbing, not the computation.
const GUIDE_HELPERS = new Set([
    "dataflow",
    "datafunction",
    "documentProperties",
    "markings",
    "notifications",
    "page",
    "relations",
    "services",
    "tables",
    "visualization",
]);

/** The scripts and skills of the manifest that the starting project's manifest in `snapshotDir` does not have. */
function added(snapshotDir) {
    const start = JSON.parse(readFileSync(path.join(snapshotDir, "mod-manifest.json"), "utf8"));
    const scripts = new Set(scriptsOf(start).map((s) => s.id));
    const skills = new Set((start.skills ?? []).map((s) => s.id));
    return {
        scripts: scriptsOf(manifest).filter((s) => !scripts.has(s.id)),
        skills: (manifest.skills ?? []).filter((s) => !skills.has(s.id)),
    };
}

/** The value after `--name` in `list`, removing both; undefined when absent. */
function takeOption(list, name) {
    const i = list.indexOf(name);
    if (i < 0) return undefined;
    const value = list[i + 1];
    if (value === undefined) fail(`${name} needs a value`);
    list.splice(i, 2);
    return value;
}

/** Text compared for a mention: lower case, with runs of whitespace (a markdown line break) as one space. */
const flat = (text) => text.toLowerCase().replace(/\s+/g, " ");

function fail(message) {
    console.error(message);
    process.exit(1);
}

function script(id) {
    const s = scriptsOf(manifest).find((x) => x.id === id);
    if (!s) {
        fail(`mod-manifest.json has no script "${id}"; scripts: ${scriptsOf(manifest).map((x) => x.id).join(", ")}`);
    }
    return s;
}

const norm = (p) => p.replace(/\\/g, "/").replace(/^\.\//, "");

function filesUnder(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]
    );
}

/** The TypeScript source of a script: its built `file` mapped back to src/scripts/. */
function sourceOf(s) {
    const rel = norm(s.file).replace(/^build\//, "").replace(/\.js$/, "");
    for (const ext of [".ts", ".js"]) {
        const p = path.join("src", "scripts", rel + ext);
        if (existsSync(p)) return p;
    }
    fail(`cannot find the source of script ${s.id} (file ${s.file}) under src/scripts/`);
}

/** The modules under src/utils/ that a source file imports, as paths relative to src/utils/ without extension. */
function utilImports(file) {
    const text = readFileSync(file, "utf8");
    const found = new Set();
    for (const m of text.matchAll(/(?:import|export)[^'"]*?from\s*["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\)/g)) {
        const spec = m[1] ?? m[2];
        if (!spec.startsWith(".")) continue;
        const abs = norm(path.relative(path.join("src", "utils"), path.resolve(path.dirname(file), spec)));
        if (!abs.startsWith("..")) found.add(abs.replace(/\.(ts|js)$/, ""));
    }
    return found;
}

switch (check) {
    case "skill": {
        const snapshot = takeOption(args, "--snapshot");
        if (args[0] === "--added") {
            if (!snapshot) fail("--added needs --snapshot <dir>");
            const skills = added(snapshot).skills;
            if (skills.length !== 1) {
                fail(`the agent added ${skills.length} skills${skills.length ? `: ${skills.map((k) => k.id).join(", ")}` : ""}, one expected`);
            }
            args[0] = skills[0].id;
            console.log(`skill: ${args[0]}`);
        }
        const id = args[0];
        const k = (manifest.skills ?? []).find((x) => x.id === id);
        if (!k) fail(`mod-manifest.json has no skill "${id}"; skills: ${(manifest.skills ?? []).map((x) => x.id).join(", ")}`);
        const skillFile = path.join("skills", id, "SKILL.md");
        if (!existsSync(skillFile)) fail(`${norm(skillFile)} does not exist`);
        const files = (manifest.files ?? []).map(norm);
        if (!files.includes(norm(skillFile))) fail(`${norm(skillFile)} is not listed in the manifest files`);
        const text = readFileSync(skillFile, "utf8");
        for (let i = 1; i < args.length; i++) {
            if (args[i] === "--mentions") {
                // A comma-separated list ({scripts:readOnly}): the SKILL.md names at least one of them.
                const listed = args[++i].split(",").filter(Boolean).map(script);
                const lower = flat(text);
                const named = listed.filter((s) => lower.includes(flat(s.id)) || (s.name && lower.includes(flat(s.name))));
                if (named.length === 0) {
                    const which = listed.map((s) => (s.name ? `${s.id} ("${s.name}")` : s.id)).join(", ");
                    fail(`${norm(skillFile)} does not name the script${listed.length > 1 ? "s" : ""} ${which}`);
                }
            } else if (args[i] === "--no-tool-names") {
                const { names } = JSON.parse(readFileSync(path.join(here, "builtin-tool-names.json"), "utf8"));
                const hits = [];
                for (const f of filesUnder(path.join("skills", id))) {
                    const body = readFileSync(f, "utf8");
                    for (const n of names) {
                        if (new RegExp(`(^|[^A-Za-z0-9_])${n}($|[^A-Za-z0-9_])`).test(body)) hits.push(`${norm(f)}: ${n}`);
                    }
                }
                if (hits.length > 0) fail(`the skill names built-in tools of Spotfire's AI:\n  ${hits.join("\n  ")}`);
            } else {
                fail(`unknown option ${args[i]}`);
            }
        }
        break;
    }
    case "added-scripts": {
        const snapshot = takeOption(args, "--snapshot");
        if (!snapshot) fail("added-scripts needs --snapshot <dir>");
        const ignored = (takeOption(args, "--ignore") ?? "").split(",").filter(Boolean);
        const scripts = added(snapshot).scripts.filter((s) => !ignored.includes(s.id));
        if (ignored.length > 0) console.log(`ignored (the agent's assertion scripts): ${ignored.join(", ")}`);
        const problems = [];
        for (const [option, kind, pick] of [
            ["--read-only", "read-only", (s) => s.isReadOnly],
            ["--action", "action", (s) => !s.isReadOnly],
        ]) {
            const want = takeOption(args, option);
            if (want === undefined) continue;
            const m = /^(\d+)(\+?)$/.exec(want);
            if (!m) fail(`${option} needs a count such as 1 or 1+, not ${want}`);
            const ids = scripts.filter(pick).map((s) => s.id);
            const ok = m[2] ? ids.length >= Number(m[1]) : ids.length === Number(m[1]);
            console.log(`${kind}: ${ids.join(", ") || "none"}`);
            if (!ok) problems.push(`the agent added ${ids.length} ${kind} script(s)${ids.length ? ` (${ids.join(", ")})` : ""}, expected ${want}`);
        }
        if (args.length > 0) fail(`unknown option ${args[0]}`);
        if (problems.length > 0) fail(problems.join("; "));
        break;
    }
    case "scripts-only": {
        const extra = scriptsOf(manifest).map((s) => s.id).filter((id) => !args.includes(id));
        if (extra.length > 0) fail(`the manifest has scripts besides ${args.join(", ")}: ${extra.join(", ")}`);
        break;
    }
    case "runs-new-action": {
        const [id, ...existing] = args;
        const skillFile = path.join("skills", id, "SKILL.md");
        if (!existsSync(skillFile)) fail(`${norm(skillFile)} does not exist`);
        const lower = flat(readFileSync(skillFile, "utf8"));
        const added = scriptsOf(manifest).filter((s) => !s.isReadOnly && !existing.includes(s.id));
        if (added.length === 0) fail(`the manifest has no action script besides ${existing.join(", ")}`);
        const named = added.filter((s) => lower.includes(flat(s.id)) || (s.name && lower.includes(flat(s.name))));
        if (named.length === 0) fail(`${norm(skillFile)} names none of the new action scripts: ${added.map((s) => s.id).join(", ")}`);
        console.log(`action: ${named.map((s) => s.id).join(", ")}`);
        break;
    }
    case "shared-util": {
        const [a, b] = args.map((id) => utilImports(sourceOf(script(id))));
        const shared = [...a].filter((m) => b.has(m) && !GUIDE_HELPERS.has(path.basename(m)));
        if (shared.length === 0) {
            fail(
                `${args[0]} and ${args[1]} share no module of their own under src/utils/ ` +
                    `(${args[0]}: ${[...a].join(", ") || "none"}; ${args[1]}: ${[...b].join(", ") || "none"})`
            );
        }
        console.log(`shared: ${shared.join(", ")}`);
        break;
    }
    default:
        fail(`unknown check "${check}"`);
}
