import { createHash } from "crypto";
import { existsSync } from "fs";
import { mkdir, readdir, readFile, rm, writeFile } from "fs/promises";
import path from "path";
import { ModType, QuietOtions, getDirname, getVersion, mkStdout } from "./utils.js";

/**
 * The files that let a coding agent (VS Code agent mode, Claude Code) work on a mod project: a short AGENTS.md that
 * points to the instructions shipped in this package (so `npm update` brings new rules), CLAUDE.md, the project skills
 * in `.claude/skills/` (clients only find skills in the project), the `spotfire` MCP server in `.mcp.json`, and the
 * development server's scripts in package.json.
 *
 * What was written is recorded in `.mods-sdk/coding-agent.json` with a hash per file, so an update replaces only the
 * files nobody changed since, and says which it kept. AGENTS.md is managed above "## Project notes"; the notes are the
 * user's and are never changed.
 */

export const RECORD_FILE = ".mods-sdk/coding-agent.json";
const NOTES_HEADING = "## Project notes";
const MARKER = "Managed by @spotfire/mods-sdk";
const SCRIPTS: Record<string, string> = {
    dev: "node node_modules/@spotfire/mods-dev-server/dev.js",
    "dev:status": "node node_modules/@spotfire/mods-dev-server/mcp.js --status",
    "dev:pair": "node node_modules/@spotfire/mods-dev-server/mcp.js --pair",
    "dev:stop": "node node_modules/@spotfire/mods-dev-server/mcp.js --stop",
    "api-index": "node node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/generate-index.mjs",
};
/** The development server with the MCP relay the instructions rely on. */
const DEV_SERVER_RANGE = "^1.5.0";

export type ProjectKind = "ai-plugin" | "action" | "agent" | "skill" | "visualization";

interface CodingAgentRecord {
    sdkVersion: string;
    kind: ProjectKind;
    /** Path relative to the project, with forward slashes, to the hash of what the SDK last wrote there. */
    files: Record<string, string>;
}

export interface CodingAgentOptions extends QuietOtions {
    /** The project folder. */
    dir?: string;
    /** Replace managed files also when they were changed. */
    force?: boolean;
    /** The kind of project; read from the manifest when not given. */
    kind?: ProjectKind;
}

export interface CodingAgentResult {
    written: string[];
    unchanged: string[];
    /** Files changed in the project since the SDK wrote them, left as they are; the new version is next to each. */
    kept: string[];
    removed: string[];
}

export function kindOfModType(modType: ModType): ProjectKind {
    switch (modType) {
        case ModType.AiPlugin:
            return "ai-plugin";
        case ModType.Agent:
            return "agent";
        case ModType.Skill:
            return "skill";
        case ModType.Visualization:
            return "visualization";
        case ModType.Action:
            return "action";
    }
}

/** The kind of an existing project, from its manifest: a visualization mod, or an action mod by what it declares. */
export async function detectKind(dir: string): Promise<ProjectKind> {
    const manifestPath = path.join(dir, "mod-manifest.json");
    if (!existsSync(manifestPath)) {
        throw new Error(`No mod-manifest.json in ${dir}: run this in a mod project.`);
    }
    const manifest = JSON.parse(await readFile(manifestPath, "utf-8"));
    if (manifest.type !== "action") {
        return "visualization";
    }
    if (Array.isArray(manifest.agents) && manifest.agents.length > 0) {
        return "agent";
    }
    const scripts: { readOnly?: boolean }[] = manifest.scripts ?? [];
    if (Array.isArray(manifest.skills) && manifest.skills.length > 0) {
        return scripts.length === 0 ? "skill" : "ai-plugin";
    }
    return "action";
}

const hash = (text: string) => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
const toPosix = (p: string) => p.split(path.sep).join("/");

async function sdkFolder() {
    return path.resolve(await getDirname(), "..");
}

/** Every file under `root`, as paths relative to it. */
async function listFiles(root: string, rel = ""): Promise<string[]> {
    const out: string[] = [];
    for (const entry of await readdir(path.join(root, rel), { withFileTypes: true })) {
        const child = rel ? path.join(rel, entry.name) : entry.name;
        if (entry.isDirectory()) {
            out.push(...(await listFiles(root, child)));
        } else {
            out.push(child);
        }
    }
    return out;
}

/** Marks a managed skill file: after the YAML front matter of a SKILL.md (clients read it first), else on top. */
function markSkillFile(rel: string, text: string, version: string) {
    if (!rel.endsWith(".md")) {
        return text;
    }
    const marker = `<!-- ${MARKER} ${version}: \`npx mods-sdk coding-agent update\` replaces this file. -->\n`;
    const front = /^---\n[\s\S]*?\n---\n/.exec(text.replace(/\r\n/g, "\n"));
    return front ? front[0] + marker + text.replace(/\r\n/g, "\n").slice(front[0].length) : marker + text;
}

/** The managed files of a project of `kind`, by path, as this SDK version writes them (AGENTS.md without its notes). */
async function managedFiles(kind: ProjectKind, version: string): Promise<Map<string, string>> {
    const sdk = await sdkFolder();
    const templates = path.join(sdk, "templates", "coding-agent");
    const projects = JSON.parse(await readFile(path.join(templates, "projects.json"), "utf-8"));
    const project: { title: string; intro: string } = projects[kind];
    const instructions = kind === "visualization" ? "instructions-visualization.md" : "instructions.md";
    const files = new Map<string, string>();
    files.set(
        "AGENTS.md",
        (await readFile(path.join(templates, "AGENTS.md"), "utf-8"))
            .replace(/\r\n/g, "\n")
            .replace("{{TITLE}}", project.title)
            .replace("{{INTRO}}", project.intro)
            .replace("{{INSTRUCTIONS}}", instructions)
            .replace(MARKER + ":", `${MARKER} ${version}:`)
    );
    files.set("CLAUDE.md", `<!-- ${MARKER} ${version}: Claude Code reads AGENTS.md through this file. -->\n@AGENTS.md\n`);
    const skillsRoot = path.join(sdk, "knowledge", "coding-agent", kind === "visualization" ? "skills-visualization" : "skills");
    if (existsSync(skillsRoot)) {
        for (const rel of await listFiles(skillsRoot)) {
            const text = await readFile(path.join(skillsRoot, rel), "utf-8");
            files.set(toPosix(path.join(".claude", "skills", rel)), markSkillFile(rel, text, version));
        }
    }
    return files;
}

function splitAgents(text: string): { managed: string; notes: string | null } {
    const normalized = text.replace(/\r\n/g, "\n");
    const at = normalized.search(/^## Project notes\s*$/m);
    return at < 0 ? { managed: normalized, notes: null } : { managed: normalized.slice(0, at), notes: normalized.slice(at) };
}

async function readRecord(dir: string): Promise<CodingAgentRecord | null> {
    const file = path.join(dir, RECORD_FILE);
    return existsSync(file) ? (JSON.parse(await readFile(file, "utf-8")) as CodingAgentRecord) : null;
}

/**
 * Writes or updates the coding-agent files of the project in `dir`. `new` and `add` write them for the first time
 * (an existing AGENTS.md that the SDK didn't write becomes the project notes); `update` refreshes them.
 */
export async function installCodingAgent(
    mode: "new" | "add" | "update",
    { dir = ".", force = false, kind, ...quiet }: CodingAgentOptions = { quiet: false }
): Promise<CodingAgentResult> {
    const stdout = mkStdout(quiet);
    const project = path.resolve(dir);
    const previous = await readRecord(project);
    if (mode === "update" && !previous) {
        throw new Error(`This project has no coding-agent files from the mods SDK yet (no ${RECORD_FILE}): run \`npx mods-sdk coding-agent add\`.`);
    }
    const projectKind = kind ?? previous?.kind ?? (await detectKind(project));
    const version = await getVersion();
    const files = await managedFiles(projectKind, version);
    const result: CodingAgentResult = { written: [], unchanged: [], kept: [], removed: [] };
    const record: CodingAgentRecord = { sdkVersion: version, kind: projectKind, files: {} };
    const templates = path.join(await sdkFolder(), "templates", "coding-agent");
    const defaultNotes = (await readFile(path.join(templates, "NOTES.md"), "utf-8")).replace(/\r\n/g, "\n");

    for (const [rel, content] of files) {
        const target = path.join(project, rel);
        const exists = existsSync(target);
        const current = exists ? (await readFile(target, "utf-8")).replace(/\r\n/g, "\n") : null;
        let write: string = content;
        let changedByUser = false;
        if (rel === "AGENTS.md") {
            const parts = current === null ? null : splitAgents(current);
            const sdkWrote = parts !== null && parts.managed.includes(MARKER);
            const notes = parts === null ? defaultNotes : sdkWrote ? (parts.notes ?? defaultNotes) : `${NOTES_HEADING}\n\n${parts.managed.trim()}\n`;
            write = `${content.trimEnd()}\n\n${notes}`;
            changedByUser = sdkWrote && previous?.files[rel] !== undefined && hash(parts!.managed.trimEnd()) !== previous.files[rel];
            if (parts !== null && !sdkWrote) {
                stdout(`📝 AGENTS.md: your text is kept under "${NOTES_HEADING}".`);
            }
            record.files[rel] = hash(content.trimEnd());
            if (!force && changedByUser) {
                await writeFile(`${target}.mods-sdk-new`, write);
                result.kept.push(rel);
                record.files[rel] = previous!.files[rel]!;
                continue;
            }
            if (current !== null && current === write) {
                result.unchanged.push(rel);
                continue;
            }
        } else {
            record.files[rel] = hash(content);
            if (current !== null && hash(current) === hash(content)) {
                result.unchanged.push(rel);
                continue;
            }
            const recorded = previous?.files[rel];
            changedByUser = current !== null && (recorded === undefined ? mode !== "new" : hash(current) !== recorded);
            if (!force && changedByUser) {
                await writeFile(`${target}.mods-sdk-new`, content);
                result.kept.push(rel);
                if (recorded !== undefined) {
                    record.files[rel] = recorded;
                } else {
                    delete record.files[rel];
                }
                continue;
            }
        }
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, write);
        result.written.push(rel);
    }

    // Files an earlier version wrote that this one no longer has, unless changed since.
    for (const [rel, recorded] of Object.entries(previous?.files ?? {})) {
        if (files.has(rel)) {
            continue;
        }
        const target = path.join(project, rel);
        if (existsSync(target) && (force || hash(await readFile(target, "utf-8")) === recorded)) {
            await rm(target);
            result.removed.push(rel);
        }
    }

    await mergeMcpConfig(project, result);
    await updatePackageJson(project, result);
    await mkdir(path.join(project, ".mods-sdk"), { recursive: true });
    await writeFile(path.join(project, RECORD_FILE), JSON.stringify(record, null, 2) + "\n");

    if (mode !== "new") {
        stdout(`🤖 Coding-agent files for a ${projectKind} project, from @spotfire/mods-sdk ${version}:`);
        for (const rel of result.written) stdout(`  written: ${rel}`);
        for (const rel of result.removed) stdout(`  removed: ${rel}`);
        for (const rel of result.kept) stdout(`  kept, as you changed it: ${rel} (the new version is ${rel}.mods-sdk-new)`);
        if (result.written.length + result.removed.length + result.kept.length === 0) stdout("  all up to date");
        if (result.written.includes("package.json")) stdout("  Run `npm install` to install the development server.");
    }
    return result;
}

/** Adds the `spotfire` server to `.mcp.json`, keeping the project's other servers. */
async function mergeMcpConfig(project: string, result: CodingAgentResult) {
    const file = path.join(project, ".mcp.json");
    const ours = JSON.parse(await readFile(path.join(await sdkFolder(), "templates", "coding-agent", "mcp.json"), "utf-8"));
    const existing = existsSync(file) ? JSON.parse(await readFile(file, "utf-8")) : {};
    const merged = { ...existing, mcpServers: { ...(existing.mcpServers ?? {}), spotfire: ours.mcpServers.spotfire } };
    if (JSON.stringify(merged) === JSON.stringify(existing)) {
        result.unchanged.push(".mcp.json");
        return;
    }
    await writeFile(file, JSON.stringify(merged, null, 4) + "\n");
    result.written.push(".mcp.json");
}

/** Adds the development server's scripts and dependency to package.json where missing or older. */
async function updatePackageJson(project: string, result: CodingAgentResult) {
    const file = path.join(project, "package.json");
    if (!existsSync(file)) {
        return;
    }
    const text = await readFile(file, "utf-8");
    const pkg = JSON.parse(text);
    pkg.scripts ??= {};
    for (const [name, command] of Object.entries(SCRIPTS)) {
        pkg.scripts[name] = command;
    }
    if (!pkg.scripts.postinstall) {
        pkg.scripts.postinstall = "npm run api-index";
    } else if (!pkg.scripts.postinstall.includes("api-index")) {
        pkg.scripts.postinstall = `${pkg.scripts.postinstall} && npm run api-index`;
    }
    pkg.devDependencies ??= {};
    const range: string | undefined = pkg.devDependencies["@spotfire/mods-dev-server"];
    if (!range || /^[\^~]?1\.[0-4]\./.test(range)) {
        pkg.devDependencies["@spotfire/mods-dev-server"] = DEV_SERVER_RANGE;
    }
    const next = JSON.stringify(pkg, null, 4) + "\n";
    if (next.replace(/\r\n/g, "\n") === text.replace(/\r\n/g, "\n")) {
        result.unchanged.push("package.json");
        return;
    }
    await writeFile(file, next);
    result.written.push("package.json");
}

/** One line for a project whose coding-agent files are older than the installed SDK, else null. */
export async function outdatedNotice(dir = "."): Promise<string | null> {
    const record = await readRecord(path.resolve(dir));
    const version = await getVersion();
    return record && record.sdkVersion !== version
        ? `The coding-agent files are from @spotfire/mods-sdk ${record.sdkVersion}; ${version} is installed. Run \`npx mods-sdk coding-agent update\`.`
        : null;
}
