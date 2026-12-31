import { fileURLToPath } from "node:url";
// Generates a condensed, grep-friendly index of the Spotfire Action Mods API (api.d.ts) in
// node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/index/: one Markdown file per namespace plus a README table of contents.
//
// Usage, in the project folder: npm run api-index
// It also runs after npm install, so the index matches the installed @spotfire/mods-api version.
//
// The index is meant for API *discovery* by a coding agent: grep it for a concept, find the type and
// member names, then get exact signatures from api.d.ts or the TypeScript language service.

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const dtsPath = path.resolve("node_modules", "@spotfire", "mods-api", "action-mods", "api.d.ts");
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "index");

// After an npm update, say when the project's coding-agent files are from an older SDK.
try {
    const record = JSON.parse(fs.readFileSync(path.resolve(".mods-sdk", "coding-agent.json"), "utf8"));
    const sdk = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json"), "utf8"));
    if (record.sdkVersion !== sdk.version) {
        console.log(`The coding-agent files are from @spotfire/mods-sdk ${record.sdkVersion}; ${sdk.version} is installed. Run \`npx mods-sdk coding-agent update\`.`);
    }
} catch {
    // No coding-agent files in this project, or unreadable: nothing to say.
}

const ts = createRequire(path.resolve("package.json"))("typescript");
const text = fs.readFileSync(dtsPath, "utf8");
const sf = ts.createSourceFile(dtsPath, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const version = /Version:\s*([\d.]+)/.exec(text)?.[1] ?? "unknown";

// Namespaces whose index section is shorter than this are merged into their nearest ancestor's file.
const MIN_FILE_LINES = 12;

// --- JSDoc helpers -------------------------------------------------------------------------

function jsDocs(node) {
    return (node.jsDoc ?? []).filter(d => d.kind === ts.SyntaxKind.JSDoc);
}

// Flattens a JSDoc comment. `{@link A.B.Name}` is parsed into link nodes; they are rendered as `Name`.
function commentText(comment) {
    if (!comment) return "";
    if (typeof comment === "string") return comment;
    return comment.map(c => {
        if (c.kind === ts.SyntaxKind.JSDocLink || c.kind === ts.SyntaxKind.JSDocLinkCode || c.kind === ts.SyntaxKind.JSDocLinkPlain) {
            return c.text?.trim() || (c.name ? c.name.getText(sf).split(".").at(-1) : "");
        }
        return c.text ?? "";
    }).join("");
}

function docComment(node) {
    return commentText(jsDocs(node).at(-1)?.comment);
}

function tagValue(node, name) {
    for (const doc of jsDocs(node)) {
        for (const tag of doc.tags ?? []) {
            if (tag.tagName.text === name) {
                return commentText(tag.comment).trim() || true;
            }
        }
    }
    return undefined;
}

const isHidden = node => tagValue(node, "ignore") !== undefined || tagValue(node, "deprecated") !== undefined;

function summary(node) {
    const s = docComment(node)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const m = /^(.+?\.)(\s|$)/.exec(s);
    const first = m ? m[1] : s;
    return first.length > 160 ? first.slice(0, 157) + "..." : first;
}

// Returns the extended capability (e.g. "AI", "LibraryRead") a declaration requires, if any.
function capability(node) {
    const group = tagValue(node, "group");
    const m = typeof group === "string" ? /^Extended capability\s*'?(\w+)'?/i.exec(group) : null;
    return m ? m[1] : undefined;
}

function annotations(node) {
    const out = [];
    const cap = capability(node);
    if (cap) out.push(`${cap} capability`);
    const since = tagValue(node, "since");
    if (typeof since === "string" && since !== "2.0") out.push(`since ${since}`);
    return out;
}

// --- Collect types -------------------------------------------------------------------------

const types = new Map(); // namespace -> [{name, kind, ...}]
const modules = [];      // [{module, names: []}]

function memberName(m) {
    if (!m.name) return undefined;
    return ts.isIdentifier(m.name) || ts.isPrivateIdentifier(m.name) || ts.isStringLiteral(m.name)
        ? m.name.text
        : m.name.getText(sf);
}

function collectMembers(decl) {
    const props = new Set();
    const methods = new Set();
    const statics = new Set();
    for (const m of decl.members ?? []) {
        if (isHidden(m)) continue;
        if (ts.isConstructorDeclaration(m) || ts.isConstructSignatureDeclaration(m)) continue;
        const mods = ts.getCombinedModifierFlags(m);
        if (mods & ts.ModifierFlags.Private) continue;
        const name = memberName(m);
        if (!name || name.startsWith("_")) continue;
        const isStatic = (mods & ts.ModifierFlags.Static) !== 0;
        const cap = capability(m);
        const mark = cap ? ` [${cap}]` : "";
        if (ts.isMethodDeclaration(m) || ts.isMethodSignature(m)) {
            (isStatic ? statics : methods).add(`${name}()${mark}`);
        } else if (ts.isPropertyDeclaration(m) || ts.isPropertySignature(m) ||
                   ts.isGetAccessorDeclaration(m) || ts.isSetAccessorDeclaration(m)) {
            (isStatic ? statics : props).add(`${name}${mark}`);
        }
    }
    return { props: [...props], methods: [...methods], statics: [...statics] };
}

// Classes such as `abstract class Data { static get IDataColumn(): TypeRef<...> }` only hold
// interface type references; they are an implementation detail and are skipped.
function isTypeRefHolder(decl) {
    const members = decl.members ?? [];
    return members.length > 0 && members.every(m =>
        ts.isGetAccessorDeclaration(m) && /^TypeRef</.test(m.type?.getText(sf) ?? ""));
}

const HERITAGE_NOISE = new Set(["Object", "IInterfaceBase", "IServiceProvider", "INodeContext", "IEnumerable"]);

function heritage(decl) {
    const parts = [];
    for (const clause of decl.heritageClauses ?? []) {
        const names = [...new Set(clause.types.map(t => {
            const inner = t.expression.getText(sf) === "Explicit" && t.typeArguments?.length ? t.typeArguments[0] : t;
            return inner.getText(sf).replace(/<.*$/, "").split(".").at(-1);
        }))].filter(n => !HERITAGE_NOISE.has(n));
        if (!names.length) continue;
        parts.push((clause.token === ts.SyntaxKind.ExtendsKeyword ? "extends " : "implements ") + names.join(", "));
    }
    return parts.join("; ");
}

function addType(ns, entry) {
    if (!types.has(ns)) types.set(ns, []);
    types.get(ns).push(entry);
}

function visitStatements(statements, ns) {
    for (const st of statements) {
        if (ts.isModuleDeclaration(st)) {
            if (ts.isStringLiteral(st.name)) {
                const names = [];
                for (const s of st.body?.statements ?? []) {
                    if (ts.isImportEqualsDeclaration(s)) names.push(s.name.text);
                }
                modules.push({ module: st.name.text, names });
                continue;
            }
            // `namespace A.B.C { }` is nested ModuleDeclarations.
            let body = st;
            let name = st.name.text;
            while (body.body && ts.isModuleDeclaration(body.body)) {
                body = body.body;
                name += "." + body.name.text;
            }
            const full = ns ? `${ns}.${name}` : name;
            if (body.body && ts.isModuleBlock(body.body)) visitStatements(body.body.statements, full);
        } else if (ts.isClassDeclaration(st) || ts.isInterfaceDeclaration(st)) {
            if (!st.name || isHidden(st) || isTypeRefHolder(st)) continue;
            addType(ns, {
                name: st.name.text,
                kind: ts.isClassDeclaration(st) ? "class" : "interface",
                heritage: heritage(st),
                summary: summary(st),
                notes: annotations(st),
                ...collectMembers(st),
            });
        } else if (ts.isEnumDeclaration(st)) {
            if (isHidden(st)) continue;
            addType(ns, {
                name: st.name.text,
                kind: "enum",
                summary: summary(st),
                notes: annotations(st),
                values: st.members.filter(m => !isHidden(m)).map(m => m.name.getText(sf)),
            });
        }
    }
}

visitStatements(sf.statements, "");

// --- Render --------------------------------------------------------------------------------

const moduleOf = new Map();
for (const { module, names } of modules) for (const n of names) moduleOf.set(n, module);

const GLOBAL = "(global)";
const nsKey = ns => ns || GLOBAL;

function renderTypes(ns) {
    const lines = [];
    for (const t of types.get(ns).sort((a, b) => a.name.localeCompare(b.name))) {
        const head = [t.kind, t.heritage].filter(Boolean).join("; ");
        const notes = t.notes.length ? ` [${t.notes.join(", ")}]` : "";
        lines.push(`- **${t.name}** (${head})${notes}${t.summary ? ": " + t.summary : ""}`);
        if (moduleOf.has(t.name) && ns.startsWith("Spotfire")) lines.push(`  - import: \`${moduleOf.get(t.name)}\``);
        if (t.kind === "enum") {
            if (t.values.length) lines.push(`  - values: ${t.values.join(", ")}`);
        } else {
            if (t.props.length) lines.push(`  - ${t.props.join(", ")}`);
            if (t.methods.length) lines.push(`  - ${t.methods.join(", ")}`);
            if (t.statics.length) lines.push(`  - static: ${t.statics.join(", ")}`);
        }
    }
    return lines;
}

// Group namespaces into files: a small namespace is merged into its nearest ancestor that has its own file.
const allNs = [...types.keys()].sort((a, b) =>
    (a.startsWith("System") - b.startsWith("System")) || a.localeCompare(b));
const sectionLines = new Map(allNs.map(ns => [ns, renderTypes(ns)]));
const fileOf = new Map();
for (const ns of allNs) {
    if (sectionLines.get(ns).length >= MIN_FILE_LINES || !ns.includes(".")) {
        fileOf.set(ns, ns);
        continue;
    }
    let parent = ns;
    let owner;
    while (parent.includes(".") && !owner) {
        parent = parent.slice(0, parent.lastIndexOf("."));
        if (fileOf.get(parent) === parent) owner = parent;
    }
    fileOf.set(ns, owner ?? ns);
}

const fileName = owner => `${nsKey(owner).replace(/[()]/g, "")}.md`;

fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith(".md")) fs.rmSync(path.join(outDir, f));
}

const toc = [];
const owners = [...new Set(allNs.map(ns => fileOf.get(ns)))];
for (const owner of owners) {
    const members = allNs.filter(ns => fileOf.get(ns) === owner);
    const importModules = [...new Set(members.flatMap(ns => types.get(ns).map(t => moduleOf.get(t.name)).filter(Boolean)))];
    const lines = [];
    lines.push(`# ${nsKey(owner)}`);
    lines.push("");
    lines.push(`Part of the Spotfire Action Mods API index (API ${version}). Generated, do not edit. See [README.md](README.md) for how to use it.`);
    lines.push("");
    if (importModules.length) {
        const example = members.flatMap(ns => types.get(ns)).find(t => moduleOf.has(t.name));
        lines.push(`**Import from:** ${importModules.map(m => `\`${m}\``).join(", ")}, e.g. \`import { ${example.name} } from "${moduleOf.get(example.name)}";\``);
    } else if (owner.startsWith("System") || owner === "") {
        lines.push("**Import:** none. These are global .NET or interop types, available without an import.");
    }
    lines.push("");
    lines.push("**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.");
    lines.push("");
    for (const ns of members) {
        lines.push(`## ${nsKey(ns)}`);
        lines.push("");
        lines.push(...sectionLines.get(ns));
        lines.push("");
    }
    fs.writeFileSync(path.join(outDir, fileName(owner)), lines.join("\n"), "utf8");
    toc.push({ owner, members, typeCount: members.reduce((n, ns) => n + types.get(ns).length, 0), lineCount: lines.length });
}

const typeCount = [...types.values()].reduce((n, l) => n + l.length, 0);
const readme = [];
readme.push(`# Spotfire Action Mods API index (API ${version})`);
readme.push("");
readme.push(`Generated from \`@spotfire/mods-api/action-mods/api.d.ts\`: ${typeCount} types in ${toc.length} files. Do not edit by hand. It is regenerated by \`npm run api-index\`, which runs after every \`npm install\`.`);
readme.push("");
readme.push("**How to use (coding agent):**");
readme.push("1. Grep this folder for a concept (e.g. `pivot`, `marking`, `filter`, `transaction`) to find candidate types and members.");
readme.push("2. Get exact signatures and documentation from `node_modules/@spotfire/mods-api/action-mods/api.d.ts`, grepping by type name, or from the TypeScript language service (hover, go to definition).");
readme.push("3. Never load `api.d.ts` or this whole folder into context.");
readme.push("");
readme.push("**Entry format:** `- **Type** (kind; extends ...) [notes]: summary`. The indented lines that follow list properties, `methods()`, `static:` members or enum values.");
readme.push("`import:` shows the ES module that exports the type. Notes show the required manifest capability (e.g. `AI capability`), and `since x.y` when the type is newer than 2.0.");
readme.push("A member marked `[AI]`, `[LibraryRead]` or `[LibraryWrite]` requires that capability in the manifest `capabilities` array.");
readme.push("");
readme.push("## Files");
readme.push("");
readme.push("| File | Namespaces | Types |");
readme.push("| --- | --- | ---: |");
for (const { owner, members, typeCount: n } of toc) {
    readme.push(`| [${fileName(owner)}](${fileName(owner)}) | ${members.map(nsKey).join(", ")} | ${n} |`);
}
readme.push("");
readme.push("## ES modules");
readme.push("");
for (const { module, names } of modules) {
    readme.push(`- \`${module}\`: ${names.join(", ")}`);
}
readme.push("");
fs.writeFileSync(path.join(outDir, "README.md"), readme.join("\n"), "utf8");

console.log(`Wrote ${toc.length} index files and README.md to ${outDir}: ${typeCount} types, ${modules.length} modules.`);
