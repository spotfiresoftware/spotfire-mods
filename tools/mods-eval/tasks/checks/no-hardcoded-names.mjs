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
//   2. the whole literal, trimmed, is N: 'asset_id', `ASSET_ID`. For a plain word (letters only, e.g. status, month,
//      field, assets, WI) this rule is case-sensitive, so the labels "Month" or "Status" are not taken for the columns
//      month and status, and it applies only where the literal is used to name a column or table:
//        (a) an argument of a call whose callee (its last identifier) is TryGetValue, Item, Contains, Remove,
//            Item.get, or contains "Column" or "Table" (case-insensitive): table.Columns.TryGetValue("status", out),
//            document.Data.Tables.Item.get("assets"), findColumn(t, "month"). For a callee matched only by containing
//            Column/Table, not when another argument of the call holds an identifier ending in Column(s) or Name(s),
//            itself or inside an array, object or parenthesis: in resolveColumn(table, monthColumn, "month", "month")
//            the column comes from monthColumn, and the literals are a label and a kind; likewise in
//            checkColumns(t, "assets", [[input.assetIdColumn, "asset id"]]);
//        (b) an index of an identifier ending in Columns or Tables (case-sensitive, as Spotfire's collections):
//            t.Columns["month"], Data.Tables["assets"]; not the script's own record keyed by a role label,
//            columns["field"], byRole["month"], and not a TypeScript indexed access type in an annotation or type
//            alias: const a: Result["assets"] = [], type A = Result["assets"];
//        (c) compared (===, ==, !==, !=) with an expression ending in .Name, on either side: c.Name === "month";
//        (d) assigned to a const, let or var whose name contains "column", "table" or "key", itself or as an element
//            or property value of an array or object literal: const STATUS_COLUMN = "status", KEY_COLUMNS = ["WI"];
//            or such an element or value of a literal that is itself an argument as in (a): getColumns(t, ["status"]);
//        (e) the fallback after ?? or || of an expression with an identifier ending in Column(s) or Name(s):
//            (dateColumn ?? "").trim() || "month".
//      Never in a type position (after <, | or &, or before > or |: Omit<Facts, "assets">, kind: "month" | "any"),
//      as a property key ({ "month": 1 }), or as the argument of any other call: notify("status"); or
//   3. N is distinctive (has a "_" or a digit, e.g. asset_id, volume_boe, price_decks) and the literal holds it as a
//      whole word: not preceded or followed by a letter, digit or "_", e.g. "Sum(volume_boe)",
//      "asset_id = 'A-001'", "no asset_id column"; so production_cost_x or my_asset_id do not match. A distinctive name
//      that is the whole literal (rule 2) matches anywhere.
// A plain word therefore matches only as a bracketed reference or as a literal naming a column or table, never in
// prose such as "Showing the shut-in status of the assets".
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
    // `naming`: the literal is used to name a column or table (rule 2's contexts), which a plain word needs.
    return { info, test: (text, naming) => bracket.test(text) || ((naming || !plain) && whole(text)) || (word !== null && word.test(text)) };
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

const NOT_CALLEE = new Set(["if", "for", "while", "switch", "catch", "function", "return", "typeof", "await", "new", "in", "of", "case", "void", "delete", "throw", "yield", "else", "do", "instanceof", "super"]);
const OBJECT_AFTER = new Set(["=", "(", ",", ":", "[", "?", "return", "=>", "??", "||", "&&"]);
const EQUALITY = new Set(["===", "==", "!==", "!="]);
const API_CALLEE = /^(TryGetValue|Item|Contains|Remove|GetColumn|GetTable)$/;
const NAMED_CALLEE = /column|table/i;
const COLUMN_IDENT = /(columns?|names?)$/i;
const DECL_NAME = /column|table|key/i;
// Rule 2(b): an index names a column or table only on Spotfire's collections (`table.Columns[...]`,
// `Data.Tables[...]`), not on the script's own records keyed by a role label (`columns["field"]`, `byRole["month"]`).
const COLLECTION = /(Columns|Tables)$/;

/**
 * The string literals and template texts of a JavaScript or TypeScript source: [{ text, offset, naming }], where
 * `naming` says the literal is used to name a column or table (rule 2's contexts (a)-(d)).
 */
function literals(src) {
    const tokens = [];
    const root = { type: "root", parent: null, arg: 0, argIds: [] };
    let frame = root;
    let i = 0;
    const last = (k = 1) => tokens[tokens.length - k]?.v ?? "";
    const push = (k, v, offset, extra = {}) => {
        const t = { k, v, offset, frame, arg: frame.arg, ...extra };
        tokens.push(t);
        return t;
    };
    const isModuleSpecifier = () => last() === "from" || last() === "import" || (last() === "(" && (last(2) === "require" || last(2) === "import"));

    /** The name declared by the nearest const/let/var before the "=" that is the last token. */
    const declared = () => {
        for (let k = tokens.length - 2, n = 0; k >= 0 && n < 40; k--, n++) {
            const v = tokens[k].v;
            if (v === ";" || v === "{" || v === "}" || v === "=") return null;
            if ((v === "const" || v === "let" || v === "var") && tokens[k + 1]?.k === "id") return tokens[k + 1].v;
        }
        return null;
    };

    const open = (type, extra = {}) => {
        frame = { type, parent: frame, arg: 0, argIds: [], openArg: frame.arg, ...extra };
    };
    const close = () => {
        if (frame.parent) frame = frame.parent;
    };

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
        const tok = push("str", "str", i, { text: "", template: true });
        let text = "";
        i++;
        while (i < src.length && src[i] !== "`") {
            if (src[i] === "\\") {
                text += src[i + 1] ?? "";
                i += 2;
            } else if (src[i] === "$" && src[i + 1] === "{") {
                i += 2;
                text += "\u27e8\u27e9";
                tok.substituted = true;
                open("subst");
                code();
                i++;
            } else {
                text += src[i++];
            }
        }
        i++;
        tok.text = text;
        // Tokens after the substitutions' see the template as the last token.
        if (tok.substituted) tokens.push({ ...tok, k: "end", v: "str" });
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

    function code() {
        while (i < src.length) {
            const c = src[i];
            const n = src[i + 1];
            if (c === "/" && n === "/") {
                while (i < src.length && src[i] !== "\n") i++;
            } else if (c === "/" && n === "*") {
                const end = src.indexOf("*/", i + 2);
                i = end < 0 ? src.length : end + 2;
            } else if (c === "'" || c === '"') {
                const module = isModuleSpecifier();
                const lit = readQuoted(c);
                push("str", "str", lit.offset, { text: lit.text, module, decl: last() === "=" ? declared() : null });
            } else if (c === "`") {
                readTemplate();
            } else if (c === "/") {
                const p = tokens[tokens.length - 1];
                const division = p && (p.k === "str" || p.k === "end" || p.k === "num" || p.k === "regex" || p.v === ")" || p.v === "]" || (p.k === "id" && !REGEX_AFTER.has(p.v)));
                if (!division) {
                    const start = i;
                    skipRegex();
                    push("regex", "regex", start);
                } else {
                    push("p", "/", i);
                    i++;
                }
            } else if (/[A-Za-z_$]/.test(c)) {
                const m = /^[\w$]+/.exec(src.slice(i, i + 200));
                push("id", m[0], i);
                // An identifier counts for the argument of the nearest call it is in, also inside an array, object or
                // parenthesis of that argument: checkColumns(t, "assets", [[input.assetIdColumn, "asset id"]]).
                for (let f = frame, arg = frame.arg; f; arg = f.openArg, f = f.parent) {
                    if (f.type === "call") {
                        (f.argIds[arg] ??= []).push(m[0]);
                        break;
                    }
                    if (f.type !== "array" && f.type !== "object" && f.type !== "group") break;
                }
                i += m[0].length;
            } else if (/[0-9]/.test(c)) {
                const m = /^[\w.]+/.exec(src.slice(i, i + 100));
                push("num", "0", i);
                i += m[0].length;
            } else if (/\s/.test(c)) {
                i++;
            } else {
                const op = /^(===|!==|==|!=|=>|\|\||&&|\?\?|\?\.|\.\.\.)/.exec(src.slice(i, i + 3));
                const v = op ? op[0] : c;
                const p = tokens[tokens.length - 1];
                const p2 = tokens[tokens.length - 2];
                if (v === "(") {
                    const call = p && p.k === "id" && !NOT_CALLEE.has(p.v) && p2?.v !== "function";
                    const owner = p2 && (p2.v === "." || p2.v === "?.") ? tokens[tokens.length - 3]?.v : null;
                    push("p", v, i);
                    if (call) {
                        open("call", { callee: p.v, owner });
                    } else {
                        open("group");
                    }
                } else if (v === "[") {
                    const index = p && (p.k === "str" || p.k === "end" || p.v === ")" || p.v === "]" || (p.k === "id" && !NOT_CALLEE.has(p.v)));
                    const decl = p?.v === "=" ? declared() : null;
                    push("p", v, i);
                    open(index ? "index" : "array", { decl });
                } else if (v === "{") {
                    if (p && p.k === "p" && p.v === "$") {
                        push("p", v, i);
                        open("subst");
                    } else {
                        const object = !p || OBJECT_AFTER.has(p.v);
                        const decl = p?.v === "=" ? declared() : null;
                        push("p", v, i);
                        open(object ? "object" : "block", { decl });
                    }
                } else if (v === ")" || v === "]" || v === "}") {
                    if (v === "}" && frame.type === "subst") {
                        close();
                        return;
                    }
                    close();
                    push("p", v, i);
                } else {
                    if (v === ",") frame.arg++;
                    push("p", v, i);
                }
                i += v.length;
            }
        }
    }

    code();

    const callNames = (f, arg) => {
        if (API_CALLEE.test(f.callee) || (f.callee === "get" && f.owner === "Item")) return true;
        if (!NAMED_CALLEE.test(f.callee)) return false;
        return !f.argIds.some((ids, k) => k !== arg && (ids ?? []).some((id) => COLUMN_IDENT.test(id)));
    };
    const endsInName = (from, step) => {
        // A member chain ending in .Name: walks from the token next to the operator, away from the literal.
        if (step < 0) {
            return tokens[from]?.v === "Name" && (tokens[from - 1]?.v === "." || tokens[from - 1]?.v === "?.");
        }
        let k = from;
        let dotted = false;
        if (tokens[k]?.k !== "id") return false;
        while (tokens[k + 1] && (tokens[k + 1].v === "." || tokens[k + 1].v === "?.") && tokens[k + 2]?.k === "id") {
            k += 2;
            dotted = true;
        }
        const after = tokens[k + 1]?.v;
        return dotted && tokens[k].v === "Name" && after !== "(" && after !== "[";
    };
    const ANNOTATED_AFTER = new Set(["const", "let", "var", "readonly", "public", "private", "protected", "static", "declare", "{", "}", ";", "(", ","]);
    const TYPE_AFTER = new Set(["<", "|", "&", "extends", "keyof", "as", "satisfies", "implements"]);
    /** The "[" at `open` is a TypeScript indexed access type, e.g. `const a: Result["assets"] = []`, not an index. */
    const indexedType = (open) => {
        let k = open - 1;
        while (tokens[k]?.k === "id" && (tokens[k - 1]?.v === "." || tokens[k - 1]?.v === "?.")) k -= 2;
        if (tokens[k]?.k !== "id") return false;
        const before = tokens[k - 1];
        if (!before) return false;
        if (TYPE_AFTER.has(before.v)) return true;
        if (before.v === "=") return tokens[k - 3]?.v === "type";
        if (before.v !== ":") return false;
        // An annotation's colon follows a declared name (`name:`, `name?:`); a ternary's or an object literal's doesn't.
        let n = k - 2;
        if (tokens[n]?.v === "?") n--;
        const name = tokens[n];
        if (name?.k !== "id" || name.frame.type === "object") return false;
        const lead = tokens[n - 1];
        return !lead || ANNOTATED_AFTER.has(lead.v);
    };
    const naming = (idx) => {
        const t = tokens[idx];
        const prev = tokens[idx - 1]?.v ?? "";
        const next = tokens[idx + 1]?.v ?? "";
        if (prev === "<" || prev === "|" || prev === "&" || next === ">" || next === "|" || next === "&") return false;
        if (next === ":" && prev !== "?") return false;
        if (EQUALITY.has(prev) && endsInName(idx - 2, -1)) return true;
        if (EQUALITY.has(next) && endsInName(idx + 2, 1)) return true;
        if (t.frame.type === "index" && prev === "[" && next === "]") {
            const owner = tokens[idx - 2];
            return owner?.k === "id" && COLLECTION.test(owner.v) && !indexedType(idx - 1);
        }
        if (t.decl && DECL_NAME.test(t.decl)) return true;
        if (prev === "??" || prev === "||") {
            for (let k = idx - 2; k >= 0 && k >= idx - 14; k--) {
                const v = tokens[k].v;
                if (v === "=" || v === ";" || v === "," || v === "{" || v === "}" || v === "=>" || v === "return") break;
                if (tokens[k].k === "id" && COLUMN_IDENT.test(v)) return true;
            }
        }
        if (t.frame.type === "call") return callNames(t.frame, t.arg);
        let f = t.frame;
        while (f.type === "array" || f.type === "object") {
            if (f.decl && DECL_NAME.test(f.decl)) return true;
            if (f.parent?.type === "call") return callNames(f.parent, f.openArg);
            f = f.parent;
        }
        return false;
    };

    const out = [];
    tokens.forEach((t, idx) => {
        if (t.k === "str" && !t.module) out.push({ text: t.text, offset: t.offset, naming: !t.substituted && naming(idx) });
    });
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
            if (!seen.has(key) && m.test(lit.text, lit.naming)) {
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
