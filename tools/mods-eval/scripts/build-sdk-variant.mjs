#!/usr/bin/env node
/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Builds the "knowledge in the mods SDK" form of a variant: the same files, with `docs/` installed by the harness as
// node_modules/@spotfire/mods-sdk/knowledge/ (the variant's `sdkKnowledge`), every path to `docs/` rewritten to that
// location, and the API index generator writing next to itself instead of into the project.
//   node scripts/build-sdk-variant.mjs variants/<source> variants/<target>
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const SDK = "node_modules/@spotfire/mods-sdk/knowledge/";
const [source, target] = process.argv.slice(2);
if (!source || !target) {
    console.error("usage: build-sdk-variant.mjs <source variant> <target variant>");
    process.exit(2);
}
// The target's own VARIANT.md (it describes the sdk form, not the source) survives a rebuild.
const variantFile = path.join(target, "VARIANT.md");
const ownVariant = existsSync(variantFile) ? readFileSync(variantFile, "utf8") : null;
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
if (ownVariant !== null) {
    writeFileSync(variantFile, ownVariant);
}

// `docs/` as a path from the project root: not part of a longer path or a URL (".../spotfire-mods/docs/").
const ROOT_DOCS = /(?<![\w./@-])docs\//g;
let rewritten = 0;
function walk(dir) {
    for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) {
            walk(full);
        } else if (/\.(md|ts|mjs|js|json)$/.test(name) && path.basename(full) !== "VARIANT.md") {
            const text = readFileSync(full, "utf8");
            const next = text.replace(ROOT_DOCS, SDK);
            if (next !== text) {
                rewritten += (text.match(ROOT_DOCS) ?? []).length;
                writeFileSync(full, next);
            }
        }
    }
}
walk(target);

const agents = path.join(target, "AGENTS.md");
const apiHeading = "## The Spotfire API\n\n";
const where =
    "The project's knowledge (guides, design patterns, pitfalls, the API index) ships with the mods SDK, in\n" +
    `\`${SDK}\`, and matches the installed SDK version. Searches that respect\n` +
    "`.gitignore` skip `node_modules`: read those files by path, or search that folder by giving it as the path.\n\n";
const agentsText = readFileSync(agents, "utf8").replace(/\r\n/g, "\n");
if (!agentsText.includes(apiHeading)) {
    throw new Error(`${agents}: no "## The Spotfire API" section; update build-sdk-variant.mjs`);
}
writeFileSync(agents, agentsText.replace(apiHeading, apiHeading + where));
const generator = path.join(target, "docs", "spotfire-api", "generate-index.mjs");
if (existsSync(generator)) {
    const text = readFileSync(generator, "utf8");
    const from = 'const outDir = path.resolve("docs", "spotfire-api", "index");';
    if (!text.includes(from)) {
        throw new Error(`${generator}: the outDir line changed; update build-sdk-variant.mjs`);
    }
    let next = text.replace(from, 'const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "index");');
    if (!/import \{[^}]*fileURLToPath[^}]*\} from "node:url"/.test(next)) {
        next = `import { fileURLToPath } from "node:url";\n${next}`;
    }
    writeFileSync(generator, next);
}
console.log(`${target}: ${rewritten} paths rewritten to ${SDK}`);
