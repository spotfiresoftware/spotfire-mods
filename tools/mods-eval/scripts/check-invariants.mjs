/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Checks, without the judge, the agent's code in each trial of an experiment against the knowledge's invariants
// (tasks/knowledge/INVARIANTS-knowledge.md in the knowledge review):
//   V1 table    every chart the script adds gets a data table (`Data.DataTableReference = …`)
//   V2 marking  … and a marking (`Data.MarkingReference = …` or `AutoConfigure()`, which sets the default one)
//   V4 title    … and a title (`Title = …`)
//   P1 page     a page is added only after looking for it by title (`Pages.AddNew` in a function that also reads a
//               page's `Title`), so a rerun doesn't add another one
//   T1 name     no `CreateUniqueName`: a table per role with a fixed name, so a rerun replaces it
//   T2 remove   no `Tables.Remove`: removing a table and adding it again leaves the charts on it with no table
//   S6 escape   no name put into an expression as `[${name}]` without escaping it
// Reads final-files/src of each trial (the files the agent added or changed) with the experiment's TypeScript, so
// comments and strings never match code. A chart counts as configured when the function that adds it sets the
// member on it, or passes it to a function of the agent's that sets the member on that parameter (one level). Text
// areas are left out (no data), and map charts are checked only for a title (their layers hold data and marking).
//   node scripts/check-invariants.mjs runs/<experiment> [--csv <file>] [--verbose]
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const root = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--csv");
const csvFile = args.includes("--csv") ? args[args.indexOf("--csv") + 1] : null;
const verbose = args.includes("--verbose");
if (!root || !existsSync(root)) {
    console.error("usage: node scripts/check-invariants.mjs <runs/experiment folder> [--csv <file>] [--verbose]");
    process.exit(2);
}
const ts = createRequire(fileURLToPath(import.meta.url))("typescript");

const CHECKS = ["V1 table", "V2 marking", "V4 title", "P1 page", "T1 name", "T2 remove", "S6 escape"];

const dirs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((d) => statSync(path.join(dir, d)).isDirectory()) : []);
function* sources(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) {
            if (e.name !== "mods-eval-graders" && e.name !== "node_modules") yield* sources(p);
        } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts")) {
            yield p;
        }
    }
}

/** `a.b.c` of a property access chain, or null. */
const chain = (n) =>
    ts.isIdentifier(n) ? n.text : ts.isPropertyAccessExpression(n) ? ((s) => (s ? `${s}.${n.name.text}` : null))(chain(n.expression)) : null;
const isFunction = (n) =>
    ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);
const enclosingFunction = (n) => {
    for (let p = n.parent; p; p = p.parent) if (isFunction(p)) return p;
    return n.getSourceFile();
};
function visit(node, f) {
    f(node);
    ts.forEachChild(node, (c) => visit(c, f));
}

/** Members set on a variable within a scope: "Title", "Data.DataTableReference", "Data.MarkingReference", "AutoConfigure()". */
function membersSet(scope, name) {
    const set = new Set();
    visit(scope, (n) => {
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
            const c = chain(n.left);
            if (c && c.startsWith(`${name}.`)) set.add(c.slice(name.length + 1));
        }
        if (ts.isCallExpression(n)) {
            const c = chain(n.expression);
            if (c === `${name}.AutoConfigure`) set.add("AutoConfigure()");
        }
    });
    return set;
}

function checkTrial(src) {
    const files = [...sources(src)].map((f) => ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.ES2022, true));
    // The agent's functions by name, with the members each sets on each parameter.
    const functions = new Map();
    for (const sf of files) {
        visit(sf, (n) => {
            let name = null;
            let fn = null;
            if (ts.isFunctionDeclaration(n) && n.name && n.body) [name, fn] = [n.name.text, n];
            else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && isFunction(n.initializer))
                [name, fn] = [n.name.text, n.initializer];
            if (!name) return;
            const params = fn.parameters.map((p) => (ts.isIdentifier(p.name) ? membersSet(fn, p.name.text) : new Set()));
            functions.set(name, params);
        });
    }
    const found = Object.fromEntries(CHECKS.map((c) => [c, []]));
    const where = (n) => {
        const sf = n.getSourceFile();
        return `${path.relative(src, sf.fileName).replace(/\\/g, "/")}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
    };
    // The agent's string constants with no `]` in them (`const X = "…"`, `const O = { k: "…" }` as `O.k`), in any file:
    // putting one in brackets needs no escaping.
    const safeConstants = new Set();
    for (const sf of files) {
        visit(sf, (n) => {
            if (!ts.isVariableDeclaration(n) || !ts.isIdentifier(n.name) || !n.initializer) return;
            let init = n.initializer;
            while (ts.isAsExpression(init) || ts.isSatisfiesExpression?.(init)) init = init.expression;
            if (ts.isStringLiteralLike(init) && !init.text.includes("]")) safeConstants.add(n.name.text);
            if (ts.isObjectLiteralExpression(init))
                for (const p of init.properties)
                    if (ts.isPropertyAssignment(p) && ts.isStringLiteralLike(p.initializer) && !p.initializer.text.includes("]"))
                        safeConstants.add(`${n.name.text}.${p.name.getText()}`);
        });
    }
    let charts = 0;
    for (const sf of files) {
        visit(sf, (n) => {
            if (!ts.isCallExpression(n)) return;
            const callee = chain(n.expression) ?? (ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : null);
            const method = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : null;
            const on = ts.isPropertyAccessExpression(n.expression) ? chain(n.expression.expression) ?? "" : "";

            if (method === "AddNew" && /(^|\.)Visuals$/.test(on)) {
                const type = n.arguments[0] ? n.arguments[0].getText() : "";
                if (/TextArea$/.test(type)) return;
                charts++;
                // The variable the chart is kept in: `const v = …AddNew(T)` or `v = …AddNew(T)`, also through
                // `existing ?? …AddNew(T)`, a conditional, parentheses or `as`.
                let variable = null;
                let p = n.parent;
                while (
                    ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isNonNullExpression(p) || ts.isConditionalExpression(p) ||
                    (ts.isBinaryExpression(p) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(p.operatorToken.kind))
                )
                    p = p.parent;
                if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) variable = p.name.text;
                else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(p.left))
                    variable = p.left.text;
                const set = new Set();
                if (variable) {
                    const scope = enclosingFunction(n);
                    for (const m of membersSet(scope, variable)) set.add(m);
                    // Passed to one of the agent's functions that sets members on that parameter.
                    visit(scope, (c) => {
                        if (!ts.isCallExpression(c)) return;
                        const name = ts.isIdentifier(c.expression) ? c.expression.text : null;
                        const params = name ? functions.get(name) : null;
                        if (!params) return;
                        c.arguments.forEach((a, i) => {
                            if (ts.isIdentifier(a) && a.text === variable && params[i]) for (const m of params[i]) set.add(m);
                        });
                    });
                }
                const at = `${where(n)} ${type}`;
                const isMap = /MapChart$/.test(type);
                if (!set.has("Title")) found["V4 title"].push(at);
                if (!isMap && !set.has("Data.DataTableReference")) found["V1 table"].push(at);
                if (!isMap && !set.has("Data.MarkingReference") && !set.has("AutoConfigure()")) found["V2 marking"].push(at);
            }

            if (method === "AddNew" && /(^|\.)Pages$/.test(on)) {
                // Looked up first: added only when a lookup found none (inside a null test, `??` or `||`), or the
                // same function reads a page's Title (a comparison or a find over the pages).
                let readsTitle = false;
                for (let a = n.parent; a && !isFunction(a); a = a.parent) {
                    if (ts.isIfStatement(a) && /null|undefined|!/.test(a.expression.getText())) readsTitle = true;
                    if (ts.isConditionalExpression(a)) readsTitle = true;
                    if (ts.isBinaryExpression(a) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(a.operatorToken.kind)) readsTitle = true;
                }
                visit(enclosingFunction(n), (c) => {
                    if (ts.isPropertyAccessExpression(c) && c.name.text === "Title" && !(ts.isBinaryExpression(c.parent) && c.parent.left === c && c.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken))
                        readsTitle = true;
                });
                if (!readsTitle) found["P1 page"].push(where(n));
            }
            if (method === "CreateUniqueName" || callee === "CreateUniqueName") found["T1 name"].push(where(n));
            if (method === "Remove" && /(^|\.)Tables$/.test(on)) found["T2 remove"].push(where(n));
        });
        // `[${name}]` in a template, with a name that isn't escaped. Left out: messages (an Error's text, an
        // `error` or `message` property, console.log) and the file's own constants whose text has no `]`.
        const isMessage = (n) => {
            for (let p = n.parent; p && !ts.isBlock(p) && !ts.isSourceFile(p); p = p.parent) {
                if (ts.isNewExpression(p) && /Error$/.test(p.expression.getText())) return true;
                if (ts.isPropertyAssignment(p) && /^(error|message|reason)$/.test(p.name.getText())) return true;
                if (ts.isCallExpression(p) && /^console\./.test(p.expression.getText())) return true;
            }
            return false;
        };
        visit(sf, (n) => {
            if (!ts.isTemplateExpression(n) || isMessage(n)) return;
            const parts = [n.head, ...n.templateSpans.map((s) => s.literal)];
            n.templateSpans.forEach((span, i) => {
                const before = parts[i].text;
                const after = parts[i + 1].text;
                if (!before.endsWith("[") || !after.startsWith("]")) return;
                const e = span.expression.getText();
                if (/replace\s*\(|Escape|escape|NameEscapedForExpression|columnRef|colRef|esc\w*\(|bracket/i.test(e)) return;
                if (safeConstants.has(e)) return;
                found["S6 escape"].push(`${where(span.expression)} [\${${e}}]`);
            });
        });
    }
    return { files: files.length, charts, found };
}

const rows = [];
for (const variant of dirs(root).filter((d) => !["inputs", "report"].includes(d))) {
    for (const task of dirs(path.join(root, variant))) {
        for (const trial of dirs(path.join(root, variant, task))) {
            const src = path.join(root, variant, task, trial, "final-files", "src");
            if (!existsSync(src)) continue;
            const r = checkTrial(src);
            rows.push({ variant, task, trial, ...r });
            if (verbose) {
                for (const c of CHECKS) for (const at of r.found[c]) console.log(`${variant} ${task} ${trial} ${c}: ${at}`);
            }
        }
    }
}

// Summary per variant: trials, charts added, and for each check the findings and the trials with any.
for (const variant of [...new Set(rows.map((r) => r.variant))]) {
    const vr = rows.filter((r) => r.variant === variant);
    const clean = vr.filter((r) => CHECKS.every((c) => r.found[c].length === 0)).length;
    console.log(`${variant}: ${vr.length} trials, ${vr.reduce((s, r) => s + r.charts, 0)} charts added; ${clean} trials with no finding`);
    for (const c of CHECKS) {
        const n = vr.reduce((s, r) => s + r.found[c].length, 0);
        const t = vr.filter((r) => r.found[c].length > 0).length;
        console.log(`  ${c.padEnd(11)} ${String(n).padStart(3)} findings in ${t} trials`);
    }
}
if (csvFile) {
    const header = ["variant", "task", "trial", "files", "charts", ...CHECKS.map((c) => c.replace(" ", "_"))];
    const lines = rows.map((r) => [r.variant, r.task, r.trial, r.files, r.charts, ...CHECKS.map((c) => r.found[c].length)].join(","));
    writeFileSync(csvFile, [header.join(","), ...lines].join("\n") + "\n");
    console.log(`wrote ${csvFile}`);
}
