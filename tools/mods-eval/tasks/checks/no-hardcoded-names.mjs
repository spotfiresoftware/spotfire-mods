/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Static check that the mod names no table or column of the user's data, so it can be reused with new data. Run in
// the evaluated workspace by a task verification command:
//   node "{taskDir}/../checks/no-hardcoded-names.mjs" --names "{taskDir}/<names-file>.json" [--allow <name>]... [--src <dir>]
// The names file is `{ "tables": [...], "columns": [...] }`: the tables and columns of the fixture the task runs on.
// `--allow` takes a name out of the list (case-insensitive), for columns or tables the starting mod or the task itself
// creates (a calculated column the mod adds may have a fixed name). `--src` scans another folder than `src`.
// Exits 1 listing each occurrence (file:line, name, the literal), 0 when there is none.
//
// What is scanned: the string literals and the static text of template literals in the .ts, .tsx, .js, .jsx, .mjs and
// .cjs files under src/. The files are tokenized (no TypeScript needed, so it also runs on a copy of the final files
// without node_modules): comments, regular expression literals and module specifiers (import ... from "x",
// import("x"), require("x"), export ... from "x") never match. In a template literal each ${...} substitution reads as
// a separator, so "[${column}]" names nothing; the code inside the substitution is scanned like any other code.
// Not scanned: declaration files (.d.ts), tests (*.test.*, *.spec.*, __tests__/), text bundles and string tables
// (files or folders named strings, messages, i18n, l10n, locale(s), text-bundle or *.strings.*, and every non-script
// file such as JSON bundles), the harness's own graders (src/scripts/mods-eval-graders/), and anything outside src/:
// tests/, skills/ (SKILL.md and docs), mod-manifest.json.
//
// Matching is on whole identifiers, case-insensitive (Spotfire's names are) except where rule 2 says. A name N is
// found in a literal when:
//   1. the literal holds N as a Spotfire column or table reference in brackets: "[N]", "[ N ]", "Sum([N])",
//      "[table].[N]";
//   2. the whole literal, trimmed, is N: "status", 'asset_id', `ASSET_ID`. For a plain word (letters only, e.g.
//      status, month, field, assets, WI) this rule is case-sensitive, so the labels "Month" or "Status" (a date-time
//      level, a heading) are not taken for the columns month and status; or
//   3. N is distinctive (has a "_" or a digit, e.g. asset_id, volume_boe, price_decks) and the literal holds it as a
//      whole word: not preceded or followed by a letter, digit or "_", e.g. "Sum(volume_boe)",
//      "asset_id = 'A-001'", "no asset_id column"; so production_cost_x or my_asset_id do not match.
// A plain word therefore matches only as a bracketed reference or as the whole literal, never in prose such as
// "Showing the shut-in status of the assets".
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

function fail(message) {
    console.error(message);
    process.exit(2);
}

const argv = process.argv.slice(2);
let namesFile = null;
let srcDir = "src";
const allow = new Set();
for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--names") {
        namesFile = argv[++i];
    } else if (a === "--allow") {
        allow.add(String(argv[++i] ?? "").toLowerCase());
    } else if (a === "--src") {
        srcDir = argv[++i];
    } else {
        fail(`unknown argument ${a}; usage: no-hardcoded-names.mjs --names <file.json> [--allow <name>]... [--src <dir>]`);
    }
}
if (!namesFile) {
    fail("usage: no-hardcoded-names.mjs --names <file.json> [--allow <name>]... [--src <dir>]");
}

let spec;
try {
    spec = JSON.parse(readFileSync(namesFile, "utf8"));
} catch (e) {
    fail(`cannot read the names file ${namesFile}: ${e.message}`);
}
// Keyed by the name as written: "WI" and "wi" are both columns of the fixture, and rule 2 tells them apart.
const names = new Map();
for (const kind of ["tables", "columns"]) {
    for (const n of spec[kind] ?? []) {
        const name = String(n);
        if (name && !allow.has(name.toLowerCase()) && !names.has(name)) {
            names.set(name, { name, kind: kind === "tables" ? "table" : "column" });
        }
    }
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const matchers = [...names.values()].map((info) => {
    const e = escapeRe(info.name);
    const bracket = new RegExp(`\\[\\s*${e}\\s*\\]`, "i");
    const plain = /^[A-Za-z]+$/.test(info.name);
    const word = plain ? null : new RegExp(`(?<![A-Za-z0-9_])${e}(?![A-Za-z0-9_])`, "i");
    const whole = (text) => (plain ? text.trim() === info.name : text.trim().toLowerCase() === info.name.toLowerCase());
    return { info, test: (text) => bracket.test(text) || whole(text) || (word !== null && word.test(text)) };
});

const SCRIPT = /\.(tsx?|jsx?|mjs|cjs)$/;
const SKIP_FILE = /(\.d\.ts$)|(\.(test|spec)\.[^.]+$)|(^(strings|messages|i18n|l10n|locales?|text-?bundles?)(\.|$))|(\.strings\.[^.]+$)/i;
const SKIP_DIR = /^(__tests__|strings|messages|i18n|l10n|locales?|text-?bundles?|node_modules|mods-eval-graders)$/i;

function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        if (e.isDirectory()) {
            return SKIP_DIR.test(e.name) ? [] : walk(path.join(dir, e.name));
        }
        return SCRIPT.test(e.name) && !SKIP_FILE.test(e.name) ? [path.join(dir, e.name)] : [];
    });
}

const REGEX_AFTER = new Set(["return", "typeof", "case", "in", "of", "new", "delete", "void", "throw", "else", "do", "yield", "await", "instanceof"]);

/** The string literals and template texts of a JavaScript or TypeScript source: [{ text, offset }]. */
function literals(src) {
    const out = [];
    let i = 0;
    // The last two significant tokens, to tell a regex from a division and a module specifier from a string.
    let prev = "";
    let prev2 = "";
    const push = (tok) => {
        prev2 = prev;
        prev = tok;
    };
    const isModuleSpecifier = () => prev === "from" || prev === "import" || (prev === "(" && (prev2 === "require" || prev2 === "import"));

    const readQuoted = (q) => {
        const start = i;
        let text = "";
        i++;
        while (i < src.length && src[i] !== q) {
            if (src[i] === "\\") {
                text += src[i + 1] ?? "";
                i += 2;
            } else if (src[i] === "\n") {
                break;
            } else {
                text += src[i++];
            }
        }
        i++;
        return { text, offset: start };
    };

    const readTemplate = () => {
        const start = i;
        let text = "";
        i++;
        while (i < src.length && src[i] !== "`") {
            if (src[i] === "\\") {
                text += src[i + 1] ?? "";
                i += 2;
            } else if (src[i] === "$" && src[i + 1] === "{") {
                i += 2;
                text += "\u27e8\u27e9";
                code(true);
                i++;
            } else {
                text += src[i++];
            }
        }
        i++;
        return { text, offset: start };
    };

    const skipRegex = () => {
        i++;
        let inClass = false;
        while (i < src.length && src[i] !== "\n") {
            const c = src[i];
            if (c === "\\") {
                i += 2;
                continue;
            }
            if (inClass) {
                if (c === "]") inClass = false;
            } else if (c === "[") {
                inClass = true;
            } else if (c === "/") {
                break;
            }
            i++;
        }
        i++;
        while (i < src.length && /[a-z]/i.test(src[i])) i++;
    };

    function code(inSubstitution) {
        let depth = 0;
        while (i < src.length) {
            const c = src[i];
            const n = src[i + 1];
            if (c === "/" && n === "/") {
                while (i < src.length && src[i] !== "\n") i++;
            } else if (c === "/" && n === "*") {
                const end = src.indexOf("*/", i + 2);
                i = end < 0 ? src.length : end + 2;
            } else if (c === "'" || c === '"') {
                const lit = readQuoted(c);
                if (!isModuleSpecifier()) out.push(lit);
                push("str");
            } else if (c === "`") {
                out.push(readTemplate());
                push("str");
            } else if (c === "/") {
                const division = prev === "str" || prev === "0" || prev === "regex" || prev === ")" || prev === "]" || (/^[\w$]/.test(prev) && !REGEX_AFTER.has(prev));
                if (!division) {
                    skipRegex();
                    push("regex");
                } else {
                    i++;
                    push("/");
                }
            } else if (/[A-Za-z_$]/.test(c)) {
                const m = /^[\w$]+/.exec(src.slice(i, i + 200));
                i += m[0].length;
                push(m[0]);
            } else if (/[0-9]/.test(c)) {
                const m = /^[\w.]+/.exec(src.slice(i, i + 100));
                i += m[0].length;
                push("0");
            } else if (/\s/.test(c)) {
                i++;
            } else {
                if (c === "{") depth++;
                if (c === "}") {
                    if (inSubstitution && depth === 0) return;
                    depth--;
                }
                i++;
                push(c);
            }
        }
    }

    code(false);
    return out;
}

function lineOf(src, offset) {
    let line = 1;
    for (let k = 0; k < offset; k++) if (src.charCodeAt(k) === 10) line++;
    return line;
}

const root = path.resolve(srcDir);
let files = [];
try {
    if (statSync(root).isDirectory()) files = walk(root);
} catch {
    files = [];
}

const found = [];
const seen = new Set();
for (const file of files.sort()) {
    const src = readFileSync(file, "utf8");
    const rel = path.relative(process.cwd(), file).split(path.sep).join("/");
    for (const lit of literals(src)) {
        for (const m of matchers) {
            const line = lineOf(src, lit.offset);
            const key = `${rel}:${line}:${m.info.name.toLowerCase()}:${lit.text}`;
            if (!seen.has(key) && m.test(lit.text)) {
                seen.add(key);
                const shown = lit.text.length > 100 ? `${lit.text.slice(0, 97)}...` : lit.text;
                found.push(`${rel}:${line}: ${m.info.kind} ${m.info.name} in ${JSON.stringify(shown)}`);
            }
        }
    }
}

const scanned = `${files.length} file(s) under ${srcDir}/, ${names.size} name(s)${allow.size ? `, allowed: ${[...allow].join(", ")}` : ""}`;
if (found.length > 0) {
    console.log(`the mod hard-codes ${found.length} name(s) of the user's data (${scanned}):`);
    for (const f of found) console.log(`  ${f}`);
    process.exit(1);
}
console.log(`no hard-coded table or column name of the user's data (${scanned})`);
