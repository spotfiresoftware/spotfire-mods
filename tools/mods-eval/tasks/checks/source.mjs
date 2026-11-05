/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Static checks on the TypeScript under src/, run in the evaluated workspace by task verification commands:
//   node "{taskDir}/../checks/source.mjs" <check> <names> [options]
// The sources are parsed with the workspace's own TypeScript, so comments never match, and only the
// `text` check looks inside strings.
// Checks (<names>: one name, or alternatives separated by |):
//   assigns <member> [--on <regex>] [--value <regex>]   an assignment to a property, e.g. `bar.SortedBars = true`
//   calls <member> [--on <regex>] [--arg <n> <regex>]... a call of a method or function, e.g. `Relations.Add(a, b, "...")`
//   new <Type>                                          a constructor call, e.g. `new NumberFormatter()`
//   uses <identifier>                                   an identifier or property name outside imports
//   text <regex>                                        a string or template literal whose text matches; in a
//                                                       template, each ${...} substitution reads as ⟨expression⟩
// Options:
//   --on <regex>     matches the object the member is accessed on, e.g. `Properties$` for `column.Properties.Formatter`
//   --value <regex>  matches the assigned value
//   --arg <n> <regex> matches the n-th argument (from 1); repeatable
//   --min <n>        at least n matches (default 1)
// Prefix a check with `not-` to fail on any match instead. Code text is matched with whitespace collapsed.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [rawCheck, names, ...args] = process.argv.slice(2);
const KINDS = ["assigns", "calls", "new", "uses", "text"];

function fail(message) {
    console.error(message);
    process.exit(1);
}

if (!rawCheck || !names) {
    fail("usage: source.mjs [not-]<assigns|calls|new|uses|text> <names> [options]");
}
const negated = rawCheck.startsWith("not-");
const kind = negated ? rawCheck.slice(4) : rawCheck;
if (!KINDS.includes(kind)) {
    fail(`unknown check "${rawCheck}"; checks: ${KINDS.join(", ")}, each also as not-<check>`);
}

const options = { on: null, value: null, args: [], min: 1 };
for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--on") {
        options.on = new RegExp(args[++i]);
    } else if (a === "--value") {
        options.value = new RegExp(args[++i]);
    } else if (a === "--arg") {
        options.args.push({ index: Number(args[++i]), pattern: new RegExp(args[++i]) });
    } else if (a === "--min") {
        options.min = Number(args[++i]);
    } else {
        fail(`unknown option ${a}`);
    }
}
const nameSet = new Set(names.split("|"));
const textPattern = kind === "text" ? new RegExp(names) : null;

let ts;
try {
    ts = createRequire(path.resolve("package.json"))("typescript");
} catch {
    fail("typescript is not installed in the workspace");
}

const normalize = (s) => s.replace(/\s+/g, " ").trim();

function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []
    );
}

function inImport(node) {
    for (let n = node.parent; n; n = n.parent) {
        if (ts.isImportDeclaration(n) || ts.isImportEqualsDeclaration(n)) {
            return true;
        }
    }
    return false;
}

/** Returns the evidence text when the node matches the check, else null. */
function match(node, sf) {
    const text = (n) => normalize(n.getText(sf));
    switch (kind) {
        case "assigns": {
            if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.EqualsToken) {
                return null;
            }
            const left = node.left;
            if (!ts.isPropertyAccessExpression(left) || !nameSet.has(left.name.text)) {
                return null;
            }
            if (options.on && !options.on.test(text(left.expression))) {
                return null;
            }
            if (options.value && !options.value.test(text(node.right))) {
                return null;
            }
            return text(node);
        }
        case "calls": {
            if (!ts.isCallExpression(node)) {
                return null;
            }
            const callee = node.expression;
            let name;
            let on = "";
            if (ts.isPropertyAccessExpression(callee)) {
                name = callee.name.text;
                on = text(callee.expression);
            } else if (ts.isIdentifier(callee)) {
                name = callee.text;
            } else {
                return null;
            }
            if (!nameSet.has(name) || (options.on && !options.on.test(on))) {
                return null;
            }
            for (const { index, pattern } of options.args) {
                const arg = node.arguments[index - 1];
                if (!arg || !pattern.test(text(arg))) {
                    return null;
                }
            }
            return text(node);
        }
        case "new": {
            if (!ts.isNewExpression(node)) {
                return null;
            }
            const type = text(node.expression).split(".").pop();
            return nameSet.has(type) ? text(node) : null;
        }
        case "uses":
            return ts.isIdentifier(node) && nameSet.has(node.text) && !inImport(node) ? text(node.parent ?? node) : null;
        case "text": {
            if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
                return textPattern.test(node.text) ? node.getText(sf) : null;
            }
            if (ts.isTemplateExpression(node)) {
                // Cooked text, with each substitution shown as ⟨expression⟩, so `\${x}` (literal text,
                // e.g. Spotfire's property syntax) and `${x}` (a JavaScript value) can be told apart.
                const cooked =
                    node.head.text + node.templateSpans.map((s) => `⟨${text(s.expression)}⟩${s.literal.text}`).join("");
                return textPattern.test(cooked) ? node.getText(sf) : null;
            }
            return null;
        }
    }
    return null;
}

const hits = [];
for (const file of walk("src")) {
    const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node) => {
        const evidence = match(node, sf);
        if (evidence !== null) {
            const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
            const short = evidence.length > 160 ? `${evidence.slice(0, 157)}...` : evidence;
            hits.push(`${file.split(path.sep).join("/")}:${line}: ${short}`);
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);
}

const described = `${kind} ${names}${options.on ? ` on /${options.on.source}/` : ""}${
    options.value ? ` with value /${options.value.source}/` : ""
}${options.args.map((a) => ` with argument ${a.index} /${a.pattern.source}/`).join("")}`;
if (negated) {
    if (hits.length > 0) {
        fail(`src/ must not contain ${described}, found:\n  ${hits.join("\n  ")}`);
    }
    console.log(`no ${described} in src/`);
} else {
    if (hits.length < options.min) {
        fail(
            `src/ needs ${options.min > 1 ? `at least ${options.min} of ` : ""}${described}, found ${hits.length}` +
                (hits.length > 0 ? `:\n  ${hits.join("\n  ")}` : "")
        );
    }
    console.log(`${described}:\n  ${hits.join("\n  ")}`);
}
