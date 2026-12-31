import { describe, expect, test, beforeAll } from "@jest/globals";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "fs";
import path from "path";
import ts from "typescript";
import { generateEnvFile } from "../src/build";
import { Manifest } from "../src/utils";

// Typechecks the code the coding agent reads in knowledge/ against the action mods API it ships with: the helpers
// (guides/utils), the snippets, and every TypeScript block of a guide, pattern or instruction file. Set
// KNOWLEDGE_DIR to check another copy of the knowledge (e.g. an evaluation variant's docs/).
//
// Helpers and snippets are whole files and must compile cleanly. Guide blocks are often fragments that use the
// surrounding script's variables, so errors that come only from a fragment's missing context are allowed: an
// undeclared name, a `return` outside a function, a module defined elsewhere in the same guide, and the `unknown`
// and implicit-any errors that follow from undeclared names. Any other error is an API the knowledge gets wrong.

const knowledge = path.resolve(process.env.KNOWLEDGE_DIR ?? "knowledge");
const api = path.resolve("../mods-api/action-mods/api.d.ts").replace(/\\/g, "/");
const project = path.resolve("tests/testprojects/knowledge-code");

// Codes a fragment's missing context produces (see above).
const FRAGMENT_CODES = new Set([
    2304, // Cannot find name
    2552, // Cannot find name, did you mean
    2580, 2582, // Cannot find name (node/test types)
    1108, // A 'return' statement can only be used within a function body
    18004, // No value exists in scope for the shorthand property
    7006, // Parameter implicitly has an 'any' type (a callback over an undeclared value)
    18046, // 'x' is of type 'unknown' (from an undeclared value)
]);

interface Block {
    file: string;
    source: string;
    line: number;
}

interface Finding {
    source: string;
    line: number;
    code: number;
    message: string;
}

const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
        const p = path.join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : [p];
    });
const slash = (p: string) => p.replace(/\\/g, "/");

let findings: Finding[] = [];
let blockCount = 0;

beforeAll(async () => {
    rmSync(project, { recursive: true, force: true });
    const blocksDir = path.join(project, "src/scripts/blocks");
    mkdirSync(blocksDir, { recursive: true });

    // Guide, pattern and instruction blocks. The visualization-mod files use the other API.
    const blocks = new Map<string, Block>();
    for (const f of walk(knowledge).filter((p) => p.endsWith(".md"))) {
        const rel = slash(path.relative(knowledge, f));
        if (/coding-agent\/(instructions-visualization|visualization-testing)\.md$/.test(rel)) continue;
        const text = readFileSync(f, "utf8").replace(/\r\n/g, "\n");
        const re = /^```(typescript|ts)\n([\s\S]*?)^```/gm;
        let m: RegExpExecArray | null;
        let n = 0;
        while ((m = re.exec(text))) {
            n++;
            const file = `${rel.replace(/[/.]/g, "_")}__${n}.ts`;
            blocks.set(file, { file, source: rel, line: text.slice(0, m.index).split("\n").length + 1 });
            // Placeholders written on purpose (`const x = /* … */;`, `f({ ... })`) keep a declared type.
            const code = m[2]
                .replace(/=\s*\/\*[^*]*?\*\/\s*;/g, "= undefined as any;")
                .replace(/\{\s*\.\.\.\s*\}/g, "(undefined as any)");
            writeFileSync(path.join(blocksDir, file), code);
        }
    }
    blockCount = blocks.size;

    // Helpers where a script's "../../utils/x" import finds them; snippets as scripts of a project.
    cpSync(path.join(knowledge, "spotfire-api/guides/utils"), path.join(project, "src/utils"), { recursive: true });
    const snippets = path.join(knowledge, "spotfire-api/snippets");
    cpSync(snippets, path.join(project, "src/scripts/snippets"), {
        recursive: true,
        filter: (p) => statSync(p).isDirectory() || p.endsWith(".ts"),
    });

    // env.d.ts as a project with the snippets' manifest gets it, against this repository's API.
    const snippetManifest = JSON.parse(readFileSync(path.join(snippets, "snippets-manifest.json"), "utf8"));
    const manifest: Manifest = {
        apiVersion: "2.8",
        type: "action",
        id: "knowledge-code",
        name: "Knowledge code",
        version: "1.0.0",
        ...snippetManifest,
    } as Manifest;
    const env = await generateEnvFile({ manifest, quiet: true });
    if (env.status !== "success") throw new Error(`env.d.ts: ${env.error.join("; ")}`);
    const envText = env.result.replace(
        /\/\/\/ <reference types="@spotfire\/mods-api\/action-mods\/api\.d\.ts" \/>/,
        `/// <reference path="${api}" />`
    );
    writeFileSync(path.join(project, "env.d.ts"), envText);

    // Guide blocks: the values every script gets, and the `<Script>Parameters` types they name, loosely.
    const declared = new Set([...envText.matchAll(/interface (\w+Parameters)\b/g)].map((m) => m[1]));
    const used = new Set<string>();
    for (const f of walk(blocksDir)) {
        for (const m of readFileSync(f, "utf8").matchAll(/:\s*([A-Z]\w*Parameters)\b/g)) used.add(m[1]);
    }
    const loose = [...used]
        .filter((t) => !declared.has(t))
        .map(
            (t) =>
                `interface ${t} { document: Spotfire.Dxp.Application.Document; application: Spotfire.Dxp.Application.AnalysisApplication; ` +
                `dataTable: Spotfire.Dxp.Data.DataTable; sourceTable: Spotfire.Dxp.Data.DataTable; table: Spotfire.Dxp.Data.DataTable; [name: string]: any }`
        );
    writeFileSync(
        path.join(project, "blocks.d.ts"),
        [
            `declare const document: Spotfire.Dxp.Application.Document;`,
            `declare const application: Spotfire.Dxp.Application.AnalysisApplication;`,
            ...loose,
            "",
        ].join("\n")
    );

    const files = [path.join(project, "env.d.ts"), path.join(project, "blocks.d.ts"), ...walk(path.join(project, "src"))];
    const program = ts.createProgram(files, {
        lib: ["lib.es2022.d.ts"],
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        moduleDetection: ts.ModuleDetectionKind.Force,
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        types: [],
    });

    findings = ts.getPreEmitDiagnostics(program).flatMap((d) => {
        if (!d.file) return [];
        const file = slash(d.file.fileName);
        const local = d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1;
        const message = ts.flattenDiagnosticMessageText(d.messageText, " ");
        const base = path.basename(file);
        let source: string;
        let line = local;
        if (file.includes("/src/scripts/blocks/") && blocks.has(base)) {
            const block = blocks.get(base)!;
            source = block.source;
            line = block.line + local - 1;
        } else if (file.includes("/src/utils/")) {
            source = `spotfire-api/guides/utils/${file.split("/src/utils/")[1]}`;
        } else if (file.includes("/src/scripts/snippets/")) {
            source = `spotfire-api/snippets/${file.split("/src/scripts/snippets/")[1]}`;
        } else {
            source = file;
        }
        return [{ source, line, code: d.code, message }];
    });
}, 300_000);

const show = (list: Finding[]) => list.map((f) => `${f.source}:${f.line} TS${f.code} ${f.message}`);

describe("knowledge code", () => {
    test("finds the code", () => {
        expect(existsSync(api)).toBeTruthy();
        expect(blockCount).toBeGreaterThan(100);
    });

    test("the helpers in guides/utils compile", () => {
        expect(show(findings.filter((f) => f.source.startsWith("spotfire-api/guides/utils/")))).toEqual([]);
    });

    test("the snippets compile", () => {
        expect(show(findings.filter((f) => f.source.startsWith("spotfire-api/snippets/")))).toEqual([]);
    });

    test("guide examples use the API as declared", () => {
        const fromBlocks = findings.filter(
            (f) => !f.source.startsWith("spotfire-api/guides/utils/") && !f.source.startsWith("spotfire-api/snippets/")
        );
        const relativeModule = (f: Finding) => f.code === 2307 && /Cannot find module '\.{1,2}\/(?!\.\.\/utils\/)/.test(f.message);
        // A module the guide itself defines in another block (e.g. "../../utils/margin" for a guide's own utils file).
        const guideModule = (f: Finding) => f.code === 2307 && /Cannot find module '\.\.\/\.\.\/utils\/(\w+)'/.test(f.message) &&
            !existsSync(path.join(knowledge, "spotfire-api/guides/utils", `${/utils\/(\w+)'/.exec(f.message)![1]}.ts`));
        expect(show(fromBlocks.filter((f) => !FRAGMENT_CODES.has(f.code) && !relativeModule(f) && !guideModule(f)))).toEqual([]);
    });
});
