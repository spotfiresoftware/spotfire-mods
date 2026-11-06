/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { listFiles } from "./fsUtil.js";

/** A place in the knowledge: file (POSIX, relative to the variant folder) and line. */
export interface Location {
    file: string;
    line: number;
}

export interface FileStats {
    file: string;
    tokens: number;
    codeTokens: number;
    unknownNames: number;
    offProject: number;
}

export interface KnowledgeStats {
    dir: string;
    files: number;
    /** Estimated tokens, 4 characters each: what an agent pays to read all of it. */
    tokens: number;
    codeTokens: number;
    codeBlocks: number;
    /** Distinct API-style names used in code: PascalCase members, and names imported from Spotfire modules. */
    apiNames: number;
    /**
     * Names used in code that appear nowhere in api.d.ts and are not defined by the knowledge itself. Code that uses
     * them does not compile; an agent that copies it learns to use names that do not exist.
     */
    unknownNames: Record<string, Location[]>;
    /** References to things a project built from the template does not have, by kind. */
    offProject: Record<OffProjectKind, Location[]>;
    /** Average words per sentence of the prose (not code). */
    wordsPerSentence: number;
    perFile: FileStats[];
}

export type OffProjectKind = "text-bundle" | "lint-rule" | "missing-helper";

const TEXT_EXTENSIONS = new Set([".md", ".ts", ".mts", ".js", ".mjs", ".json", ".yaml", ".yml", ".txt"]);
const CODE_FENCE = /^```(ts|typescript|js|javascript|tsx)?\s*$/;
const JS_GLOBALS = new Set([
    "Array", "Boolean", "BigInt", "Date", "Error", "Infinity", "JSON", "Map", "Math", "NaN", "Number", "Object",
    "Promise", "RangeError", "RegExp", "Set", "String", "Symbol", "TypeError", "WeakMap", "WeakSet",
    "OutParam", "RefParam", "TypedArray", "RegisterEntryPoint", "Spotfire", "System",
    // Static members of JavaScript built-ins.
    "POSITIVE_INFINITY", "NEGATIVE_INFINITY", "MAX_SAFE_INTEGER", "MIN_SAFE_INTEGER", "MAX_VALUE", "MIN_VALUE",
    "EPSILON", "PI", "E", "LN2", "LN10", "SQRT2", "UTC"
]);

/** Every identifier in api.d.ts: a name found nowhere in it is not part of the API. */
export async function loadApiNames(apiDts: string): Promise<Set<string>> {
    const text = await readFile(apiDts, "utf8");
    return new Set(text.match(/[A-Za-z_$][\w$]*/g) ?? []);
}

interface CodeChunk {
    file: string;
    /** Line in the file where the chunk starts (1-based). */
    firstLine: number;
    text: string;
}

/** Measures the knowledge in a variant folder (or any folder of docs). */
export async function analyzeKnowledge(dir: string, apiNames: Set<string>): Promise<KnowledgeStats> {
    const files = (await listFiles(dir, (n) => n === "node_modules" || n === ".git")).filter((f) =>
        TEXT_EXTENSIONS.has(path.extname(f).toLowerCase())
    );
    const helpers = new Set(files.filter((f) => /\.m?ts$/.test(f)).map((f) => path.basename(f).replace(/\.m?ts$/, "")));
    const chunks: CodeChunk[] = [];
    const prose: string[] = [];
    const perFile: FileStats[] = [];
    const offProject: KnowledgeStats["offProject"] = { "text-bundle": [], "lint-rule": [], "missing-helper": [] };
    let tokens = 0;
    let codeTokens = 0;
    let codeBlocks = 0;

    for (const file of files) {
        const text = await readFile(path.join(dir, file), "utf8");
        const fileTokens = Math.round(text.length / 4);
        tokens += fileTokens;
        const ext = path.extname(file).toLowerCase();
        let fileCode: CodeChunk[] = [];
        if (ext === ".md") {
            const split = splitMarkdown(file, text);
            fileCode = split.code;
            prose.push(split.prose);
            codeBlocks += split.code.length;
            for (const loc of matchLines(file, split.proseLines, /\b(?:lint\b[^\n]*?\b)?[EW]0\d\d\b/)) {
                offProject["lint-rule"].push(loc);
            }
        } else if (ext === ".ts" || ext === ".mts") {
            fileCode = [{ file, firstLine: 1, text }];
            codeBlocks++;
        }
        chunks.push(...fileCode);
        const fileCodeTokens = Math.round(fileCode.reduce((n, c) => n + c.text.length, 0) / 4);
        codeTokens += fileCodeTokens;
        let fileOff = 0;
        for (const chunk of fileCode) {
            for (const loc of matchChunk(chunk, /\bT\(\s*["'`]/g)) {
                offProject["text-bundle"].push(loc);
                fileOff++;
            }
            for (const m of matchChunkGroups(chunk, /from\s+["'](\.{1,2}\/[^"']+)["']/g)) {
                const name = path.basename(m.group).replace(/\.(m?ts|js)$/, "");
                if (!helpers.has(name)) {
                    offProject["missing-helper"].push(m.loc);
                    fileOff++;
                }
            }
        }
        fileOff += offProject["lint-rule"].filter((l) => l.file === file).length;
        perFile.push({ file, tokens: fileTokens, codeTokens: fileCodeTokens, unknownNames: 0, offProject: fileOff });
    }

    const defined = definedNames(chunks);
    const used = new Map<string, Location[]>();
    for (const chunk of chunks) {
        for (const { name, loc } of apiStyleNames(chunk)) {
            const list = used.get(name) ?? [];
            list.push(loc);
            used.set(name, list);
        }
    }
    const unknownNames: Record<string, Location[]> = {};
    for (const [name, locs] of [...used].sort(([a], [b]) => a.localeCompare(b))) {
        if (!apiNames.has(name) && !defined.has(name) && !JS_GLOBALS.has(name)) {
            unknownNames[name] = locs;
            for (const loc of locs) {
                const f = perFile.find((p) => p.file === loc.file);
                if (f) {
                    f.unknownNames++;
                }
            }
        }
    }

    const sentences = prose
        .join("\n")
        .split(/[.!?](?:\s|$)|\n\s*\n|\n[-*|#]/)
        .map((s) => s.trim().split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length)
        .filter((n) => n >= 3);
    return {
        dir,
        files: files.length,
        tokens,
        codeTokens,
        codeBlocks,
        apiNames: used.size,
        unknownNames,
        offProject,
        wordsPerSentence: sentences.length ? Math.round((sentences.reduce((a, b) => a + b, 0) / sentences.length) * 10) / 10 : 0,
        perFile: perFile.sort((a, b) => b.tokens - a.tokens)
    };
}

/** Separates fenced TypeScript/JavaScript code from the prose of a Markdown file. */
function splitMarkdown(file: string, text: string): { code: CodeChunk[]; prose: string; proseLines: { line: number; text: string }[] } {
    const lines = text.split(/\r?\n/);
    const code: CodeChunk[] = [];
    const proseLines: { line: number; text: string }[] = [];
    let open: { lang: boolean; start: number; body: string[] } | null = null;
    lines.forEach((line, i) => {
        if (open) {
            if (/^```\s*$/.test(line)) {
                if (open.lang) {
                    code.push({ file, firstLine: open.start + 1, text: open.body.join("\n") });
                }
                open = null;
            } else {
                open.body.push(line);
            }
            return;
        }
        const fence = /^```(\S*)/.exec(line);
        if (fence) {
            open = { lang: CODE_FENCE.test(line) && fence[1] !== "", start: i + 1, body: [] };
            return;
        }
        proseLines.push({ line: i + 1, text: line });
    });
    // Inline code spans are not prose.
    const prose = proseLines.map((l) => l.text.replace(/`[^`]*`/g, " ")).join("\n");
    return { code, prose, proseLines };
}

function matchLines(file: string, lines: { line: number; text: string }[], pattern: RegExp): Location[] {
    return lines.filter((l) => pattern.test(l.text)).map((l) => ({ file, line: l.line }));
}

function lineOf(chunk: CodeChunk, index: number): Location {
    return { file: chunk.file, line: chunk.firstLine + (chunk.text.slice(0, index).match(/\n/g)?.length ?? 0) };
}

function matchChunk(chunk: CodeChunk, pattern: RegExp): Location[] {
    return [...chunk.text.matchAll(pattern)].map((m) => lineOf(chunk, m.index ?? 0));
}

function matchChunkGroups(chunk: CodeChunk, pattern: RegExp): { group: string; loc: Location }[] {
    return [...chunk.text.matchAll(pattern)].map((m) => ({ group: m[1]!, loc: lineOf(chunk, m.index ?? 0) }));
}

/** Names the knowledge defines itself: declarations, parameters and object or interface keys. */
function definedNames(chunks: CodeChunk[]): Set<string> {
    const names = new Set<string>();
    const patterns = [
        /\b(?:function|class|interface|type|enum|const|let|var|namespace)\s+([A-Za-z_$][\w$]*)/g,
        /^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\??\s*[:(]/gm,
        /[{,]\s*([A-Za-z_$][\w$]*)\s*:/g,
        /\b([A-Za-z_$][\w$]*)\s*=>/g
    ];
    for (const chunk of chunks) {
        for (const p of patterns) {
            for (const m of chunk.text.matchAll(p)) {
                names.add(m[1]!);
            }
        }
    }
    return names;
}

/** PascalCase member names (`.Name`) and names imported or destructured from Spotfire and .NET modules. */
function apiStyleNames(chunk: CodeChunk): { name: string; loc: Location }[] {
    const out: { name: string; loc: Location }[] = [];
    const text = chunk.text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
    for (const m of text.matchAll(/(?<=[\w$)\]!?]\s*)\.([A-Z][\w$]*)/g)) {
        out.push({ name: m[1]!, loc: lineOf(chunk, m.index ?? 0) });
    }
    const imports = /import\s*\{([^}]*)\}\s*from\s*["'](?:spotfire|system)[^"']*["']|const\s*\{([^}]*)\}\s*=\s*(?:Spotfire|System)\b/g;
    for (const m of text.matchAll(imports)) {
        for (const part of (m[1] ?? m[2] ?? "").split(",")) {
            const name = part.trim().split(/\s+as\s+|\s*:\s*/)[0]!.trim();
            if (/^[A-Za-z_$][\w$]*$/.test(name)) {
                out.push({ name, loc: lineOf(chunk, m.index ?? 0) });
            }
        }
    }
    return out;
}

const total = (r: Record<string, Location[]>) => Object.values(r).reduce((n, l) => n + l.length, 0);

/** A side-by-side summary of one or more variants, and the details of each. */
export function formatKnowledgeStats(all: KnowledgeStats[], opts: { top: number }): string {
    const lines: string[] = [];
    const name = (s: KnowledgeStats) => path.basename(s.dir);
    const width = Math.max(...all.map((s) => name(s).length), 8);
    lines.push(
        `${"variant".padEnd(width)}  files  tokens    code    API names  unknown  off-project  words/sentence`,
        ...all.map(
            (s) =>
                `${name(s).padEnd(width)}  ${String(s.files).padStart(5)}  ${kilo(s.tokens).padStart(6)}  ${kilo(s.codeTokens).padStart(6)}` +
                `  ${String(s.apiNames).padStart(9)}  ${String(Object.keys(s.unknownNames).length).padStart(7)}` +
                `  ${String(total(s.offProject)).padStart(11)}  ${String(s.wordsPerSentence).padStart(14)}`
        )
    );
    for (const s of all) {
        lines.push("", `${name(s)} (${s.dir})`);
        lines.push(
            `  off-project references: ${s.offProject["text-bundle"].length} text bundle T("..."), ` +
                `${s.offProject["lint-rule"].length} lint rules, ${s.offProject["missing-helper"].length} imports of missing helpers`
        );
        const unknown = Object.entries(s.unknownNames);
        if (unknown.length > 0) {
            lines.push(`  unknown names in code (${unknown.length}):`);
            for (const [n, locs] of unknown.sort((a, b) => b[1].length - a[1].length).slice(0, opts.top)) {
                lines.push(`    ${n} ×${locs.length}: ${locs.slice(0, 3).map((l) => `${l.file}:${l.line}`).join(", ")}${locs.length > 3 ? ", …" : ""}`);
            }
        }
        lines.push(`  largest files:`);
        for (const f of s.perFile.slice(0, opts.top)) {
            const flags = [f.unknownNames ? `${f.unknownNames} unknown` : "", f.offProject ? `${f.offProject} off-project` : ""].filter(Boolean);
            lines.push(`    ${kilo(f.tokens).padStart(6)}  ${f.file}${flags.length ? `  (${flags.join(", ")})` : ""}`);
        }
    }
    return lines.join("\n");
}

function kilo(n: number): string {
    return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
}
