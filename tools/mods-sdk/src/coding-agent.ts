import { createHash } from "crypto";
import { existsSync } from "fs";
import { copyFile, mkdir, readdir, readFile, realpath, rm, writeFile } from "fs/promises";
import path from "path";
import { ModType, QuietOtions, getDirname, getVersion, maxKnownApiVersion, mkStdout, packageRanges } from "./utils.js";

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
/** The packages a project gets from a test release's tarballs instead of the registry. */
const RELEASE_PACKAGES = ["@spotfire/mods-sdk", "@spotfire/mods-api", "@spotfire/mods-dev-server"];
/** Set in the SDK's package.json by tools/release/make-test-release.mjs, to the release's label; absent in a real release. */
const TEST_RELEASE_FIELD = "spotfireModsTestRelease";
/** A test release's tarball of one of RELEASE_PACKAGES, by file name. */
const RELEASE_TARBALL = /^spotfire-mods-(sdk|api|dev-server)-.*\.tgz$/;

/** Where a test release's packages are: the tarball of each of RELEASE_PACKAGES, by package name. */
export interface PackageSource {
    label: string;
    tarballs: Record<string, string>;
}

/** A project of one mod, by its kind, or a workspace: a folder whose mods are in sub-folders, sharing the coding-agent files. */
export type ProjectKind = ModKind | "workspace";
export type ModKind = "ai-plugin" | "action" | "agent" | "skill" | "visualization";

/** A mod of a workspace. */
export interface WorkspaceMod {
    /** Its folder, relative to the workspace, with forward slashes. */
    folder: string;
    kind: ModKind;
    id: string;
}

const MANIFEST = "mod-manifest.json";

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
    /** Where the `@spotfire` packages come from; found with `testReleasePackages` when not given, null for the registry. */
    packages?: PackageSource | null;
}

export interface CodingAgentResult {
    written: string[];
    unchanged: string[];
    /** Files changed in the project since the SDK wrote them, left as they are; the new version is next to each. */
    kept: string[];
    removed: string[];
}

export function kindOfModType(modType: ModType): ModKind {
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

/**
 * The kind of an existing project: from its manifest for a mod project (a visualization mod, or an action mod by what
 * it declares), else a workspace of the mods below it.
 */
export async function detectKind(dir: string): Promise<ProjectKind> {
    return existsSync(path.join(dir, MANIFEST)) ? modKind(dir) : "workspace";
}

async function modKind(dir: string): Promise<ModKind> {
    const manifest = JSON.parse(await readFile(path.join(dir, MANIFEST), "utf-8"));
    if (manifest.type !== "action") {
        return "visualization";
    }
    if (Array.isArray(manifest.agents) && manifest.agents.length > 0) {
        return "agent";
    }
    const scripts = (manifest.scripts?.length ?? 0) + (manifest.readOnlyScripts?.length ?? 0);
    if (Array.isArray(manifest.skills) && manifest.skills.length > 0) {
        return scripts === 0 ? "skill" : "ai-plugin";
    }
    return "action";
}

/**
 * The mods of a workspace, found as the development server finds them: folders with a mod-manifest.json, up to three
 * folders down, skipping node_modules and folders whose name starts with a dot.
 */
export async function findMods(root: string, depth = 3, rel = ""): Promise<WorkspaceMod[]> {
    const mods: WorkspaceMod[] = [];
    let entries;
    try {
        entries = await readdir(path.join(root, rel), { withFileTypes: true });
    } catch {
        return mods;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (!entry.isDirectory() || entry.name === "node_modules" || entry.name.startsWith(".")) {
            continue;
        }
        const folder = rel ? `${rel}/${entry.name}` : entry.name;
        const dir = path.join(root, folder);
        if (existsSync(path.join(dir, MANIFEST))) {
            const manifest = JSON.parse(await readFile(path.join(dir, MANIFEST), "utf-8"));
            mods.push({ folder, kind: await modKind(dir), id: String(manifest.id ?? entry.name) });
        } else if (depth > 1) {
            mods.push(...(await findMods(root, depth - 1, folder)));
        }
    }
    return mods;
}

const hash = (text: string) => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
const toPosix = (p: string) => p.split(path.sep).join("/");

async function sdkFolder() {
    return path.resolve(await getDirname(), "..");
}

/**
 * For a test release of the SDK (its package.json has `spotfireModsTestRelease`), where its packages are: the `file:`
 * tarballs that the package.json which installed it declares, i.e. the one above the `node_modules` the SDK is in (the
 * testers' `mods-test` folder, or a project that uses the tarballs already). Null for a real release, which projects
 * get from the registry.
 */
export async function testReleasePackages(sdkDir?: string): Promise<PackageSource | null> {
    const sdk = sdkDir ?? (await sdkFolder());
    const label = await testReleaseLabel(sdk);
    if (!label) {
        return null;
    }
    const parts = (await realpath(sdk)).split(path.sep);
    const at = parts.lastIndexOf("node_modules");
    const root = at > 0 ? parts.slice(0, at).join(path.sep) || path.sep : null;
    const manifest = root ? path.join(root, "package.json") : null;
    const missing = (why: string) =>
        new Error(
            `This mods SDK is test release ${label}, but ${why}. Install the release with its install.ps1 (or install.sh) and run the SDK from that folder.`
        );
    if (!manifest || !existsSync(manifest)) {
        throw missing("it is not installed from the release's packages");
    }
    const pkg = JSON.parse(await readFile(manifest, "utf-8"));
    const tarballs: Record<string, string> = {};
    for (const name of RELEASE_PACKAGES) {
        const spec: unknown = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
        const file = typeof spec === "string" && spec.startsWith("file:") ? path.resolve(root!, spec.slice(5)) : null;
        if (!file || !file.endsWith(".tgz") || !existsSync(file)) {
            throw missing(`${manifest} has no tarball for ${name}`);
        }
        tarballs[name] = file;
    }
    return { label, tarballs };
}

/** The label of this SDK's test release (such as test.25), or null for an SDK from the registry. */
export async function testReleaseLabel(sdkDir?: string): Promise<string | null> {
    const sdk = sdkDir ?? (await sdkFolder());
    const label: unknown = JSON.parse(await readFile(path.join(sdk, "package.json"), "utf-8"))[TEST_RELEASE_FIELD];
    return typeof label === "string" && label ? label : null;
}

/** A dependency on a test release's tarball: in the project's `vendor/`, a workspace's `../vendor/`, or elsewhere. */
export function isReleaseTarball(spec: unknown): spec is string {
    return typeof spec === "string" && spec.startsWith("file:") && RELEASE_TARBALL.test(path.posix.basename(spec.slice(5)));
}

/**
 * For an SDK from the registry, moves a project off a test release's tarballs: each `@spotfire` dependency on one gets
 * its registry range from `ranges`, and the test-release tarballs in the project's own `vendor/` go, with the folder
 * if that leaves it empty. The .gitignore keeps its `vendor/` line. Returns the packages switched and the files
 * removed, relative to the project.
 */
export async function leaveTestRelease(
    project: string,
    pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> },
    ranges: Record<string, string>
): Promise<{ switched: string[]; removed: string[] }> {
    const switched: string[] = [];
    for (const name of RELEASE_PACKAGES) {
        for (const section of [pkg.dependencies, pkg.devDependencies]) {
            if (section && isReleaseTarball(section[name])) {
                section[name] = ranges[name]!;
                switched.push(name);
            }
        }
    }
    const removed: string[] = [];
    const vendor = path.join(project, "vendor");
    if (existsSync(vendor)) {
        for (const file of await readdir(vendor)) {
            if (RELEASE_TARBALL.test(file)) {
                await rm(path.join(vendor, file));
                removed.push(`vendor/${file}`);
            }
        }
        await removeIfEmpty(vendor);
    }
    return { switched, removed };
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

const instructionsFile = (kind: ModKind) => (kind === "visualization" ? "instructions-visualization.md" : "instructions.md");

/**
 * The managed files of a project of `kind`, by path, as this SDK version writes them (AGENTS.md without its notes). A
 * workspace's AGENTS.md lists its `mods`, and it gets the skills of each kind of mod in it.
 */
async function managedFiles(kind: ProjectKind, version: string, mods: WorkspaceMod[]): Promise<Map<string, string>> {
    const sdk = await sdkFolder();
    const templates = path.join(sdk, "templates", "coding-agent");
    const projects: Record<string, { title: string; intro: string; label: string }> = JSON.parse(
        await readFile(path.join(templates, "projects.json"), "utf-8")
    );
    const files = new Map<string, string>();
    let agents: string;
    if (kind === "workspace") {
        const list = mods.length
            ? mods
                  .map(
                      (mod) =>
                          `- \`${mod.folder}/\`: ${projects[mod.kind]!.label} \`${mod.id}\`; read ` +
                          `\`node_modules/@spotfire/mods-sdk/knowledge/coding-agent/${instructionsFile(mod.kind)}\``
                  )
                  .join("\n")
            : "There are no mods here yet: `workspace.md` says how to choose the mods a request needs and create them.";
        agents = (await readFile(path.join(templates, "AGENTS-workspace.md"), "utf-8")).replace(/\r\n/g, "\n").replace("{{MODS}}", list);
    } else {
        const project = projects[kind]!;
        agents = (await readFile(path.join(templates, "AGENTS.md"), "utf-8"))
            .replace(/\r\n/g, "\n")
            .replace("{{TITLE}}", project.title)
            .replace("{{INTRO}}", project.intro)
            .replace("{{INSTRUCTIONS}}", instructionsFile(kind));
    }
    files.set("AGENTS.md", agents.replace(MARKER + ":", `${MARKER} ${version}:`));
    files.set("CLAUDE.md", `<!-- ${MARKER} ${version}: Claude Code reads AGENTS.md through this file. -->\n@AGENTS.md\n`);
    if (kind === "workspace") {
        // The starters' tasks run scripts of a mod's package.json, which the workspace's lacks.
        files.set(".vscode/tasks.json", await readFile(path.join(templates, "vscode-tasks-workspace.json"), "utf-8"));
    }
    // An empty workspace gets the action mods' skills, whose design skill helps to plan the first mods.
    const kinds = new Set(kind === "workspace" ? (mods.length ? mods.map((mod) => mod.kind) : ["ai-plugin"]) : [kind]);
    const skillFolders = new Set([...kinds].map((k) => (k === "visualization" ? "skills-visualization" : "skills")));
    for (const folder of skillFolders) {
        const skillsRoot = path.join(sdk, "knowledge", "coding-agent", folder);
        if (!existsSync(skillsRoot)) {
            continue;
        }
        for (const rel of await listFiles(skillsRoot)) {
            const text = await readFile(path.join(skillsRoot, rel), "utf-8");
            files.set(toPosix(path.join(".claude", "skills", rel)), markSkillFile(rel, text, version));
        }
    }
    return files;
}

/** Whether `text` is the file `rel` as a mod starter has it, such as the tasks a project of one mod keeps when it becomes a workspace. */
async function isStarterFile(rel: string, text: string) {
    const templates = path.join(await sdkFolder(), "templates");
    for (const type of await readdir(templates)) {
        const file = path.join(templates, type, "starter", rel);
        if (existsSync(file) && hash(await readFile(file, "utf-8")) === hash(text)) {
            return true;
        }
    }
    return false;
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
 * (an existing AGENTS.md that the SDK didn't write becomes the project notes); `update` refreshes them. A folder without
 * a mod-manifest.json is a workspace: the files are for the mods below it, which share its package.json (npm workspaces)
 * and development server, and lose the coding-agent files and scripts they had as projects of their own.
 */
export async function installCodingAgent(
    mode: "new" | "add" | "update",
    { dir = ".", force = false, kind, packages, ...quiet }: CodingAgentOptions = { quiet: false }
): Promise<CodingAgentResult> {
    const stdout = mkStdout(quiet);
    const project = path.resolve(dir);
    const previous = await readRecord(project);
    if (mode === "update" && !previous) {
        throw new Error(`This project has no coding-agent files from the mods SDK yet (no ${RECORD_FILE}): run \`npx mods-sdk coding-agent add\`.`);
    }
    const source = packages === undefined ? await testReleasePackages() : packages;
    // The recorded kind, unless the project became a workspace or a mod project since.
    const isWorkspace = !existsSync(path.join(project, MANIFEST));
    const projectKind = kind ?? (previous && (previous.kind === "workspace") === isWorkspace ? previous.kind : await detectKind(project));
    const mods = projectKind === "workspace" ? await findMods(project) : [];
    const version = await getVersion();
    const files = await managedFiles(projectKind, version, mods);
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
            changedByUser =
                current !== null &&
                (recorded === undefined ? mode !== "new" && !(await isStarterFile(rel, current)) : hash(current) !== recorded);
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
    if (projectKind === "workspace") {
        await mergeWorkspaceSettings(project, mods, result);
        await updateWorkspacePackageJson(project, mods, version, result, source);
        for (const mod of mods) {
            await prepareWorkspaceMod(project, mod, source, version, defaultNotes, result, stdout);
        }
    } else {
        await updatePackageJson(project, version, result, source);
    }
    await mkdir(path.join(project, ".mods-sdk"), { recursive: true });
    await writeFile(path.join(project, RECORD_FILE), JSON.stringify(record, null, 2) + "\n");

    if (mode !== "new") {
        const what =
            projectKind === "workspace"
                ? `a workspace of ${mods.length} mod${mods.length === 1 ? "" : "s"}${mods.length ? ` (${mods.map((mod) => mod.folder).join(", ")})` : ""}`
                : `a ${projectKind} project`;
        stdout(`🤖 Coding-agent files for ${what}, from @spotfire/mods-sdk ${version}:`);
        for (const rel of result.written) stdout(`  written: ${rel}`);
        for (const rel of result.removed) stdout(`  removed: ${rel}`);
        for (const rel of result.kept) stdout(`  kept, as you changed it: ${rel} (the new version is ${rel}.mods-sdk-new)`);
        if (result.written.length + result.removed.length + result.kept.length === 0) stdout("  all up to date");
        if (result.written.includes("package.json")) stdout("  Run `npm install` in the project to install the packages.");
    }
    return result;
}

/** The schemas of the mods' manifests, as the starters' `.vscode/settings.json` refer to them. */
const MANIFEST_SCHEMAS = {
    action: "./node_modules/@spotfire/mods-api/action-mods/schema.json",
    visualization: "./node_modules/@spotfire/mods-api/visualization-mods/schema.json",
};

/**
 * Points VS Code at the right schema for each mod of a workspace, in `.vscode/settings.json`. VS Code reads the
 * starters' `/mod-manifest.json` as `**\/mod-manifest.json`, which in a workspace matches every mod's manifest, so a
 * visualization mod's was checked against the action mods' schema. The entries for these schemas become one per
 * schema, listing its mods' manifests; the project's other settings and schemas stay.
 */
async function mergeWorkspaceSettings(project: string, mods: WorkspaceMod[], result: CodingAgentResult) {
    const rel = ".vscode/settings.json";
    const file = path.join(project, ".vscode", "settings.json");
    const text = existsSync(file) ? await readFile(file, "utf-8") : null;
    const ours = Object.entries(MANIFEST_SCHEMAS)
        .map(([schema, url]) => ({
            fileMatch: mods.filter((mod) => (mod.kind === "visualization") === (schema === "visualization")).map((mod) => `/${mod.folder}/${MANIFEST}`),
            url,
        }))
        .filter((entry) => entry.fileMatch.length > 0);
    let settings: Record<string, unknown>;
    try {
        settings = text === null ? {} : JSON.parse(text);
    } catch {
        // VS Code allows comments in settings.json, which JSON.parse doesn't: the user adds the entries.
        await writeFile(`${file}.mods-sdk-new`, JSON.stringify({ "json.schemas": ours }, null, 4) + "\n");
        result.kept.push(rel);
        return;
    }
    const urls: string[] = Object.values(MANIFEST_SCHEMAS);
    const existing = settings["json.schemas"];
    const others = Array.isArray(existing) ? existing.filter((entry) => !urls.includes(entry?.url)) : [];
    const schemas = [...others, ...ours];
    if (schemas.length > 0) {
        settings["json.schemas"] = schemas;
    } else {
        delete settings["json.schemas"];
    }
    if (text === null && Object.keys(settings).length === 0) {
        return;
    }
    await mkdir(path.dirname(file), { recursive: true });
    await writeJson(file, text, settings, rel, result);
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

/**
 * Adds the development server's scripts and dependency to package.json where missing or older. With a test release's
 * `packages`, the project gets their tarballs in `vendor/` and depends on those instead of the registry; without, a
 * project on a test release's tarballs moves to the registry.
 */
async function updatePackageJson(project: string, version: string, result: CodingAgentResult, packages: PackageSource | null) {
    const file = path.join(project, "package.json");
    if (!existsSync(file)) {
        return;
    }
    const text = await readFile(file, "utf-8");
    const pkg = JSON.parse(text);
    const ranges = packageRanges(version, maxKnownApiVersion());
    addDevServer(pkg, ranges["@spotfire/mods-dev-server"]);
    if (packages) {
        await vendorPackages(project, pkg, packages, result);
    } else {
        result.removed.push(...(await leaveTestRelease(project, pkg, ranges)).removed);
    }
    await writeJson(file, text, pkg, "package.json", result);
}

/**
 * The development server's scripts, and its dependency where missing or older than the one with the MCP relay
 * (DEV_SERVER_VERSION): then `devServerRange`.
 */
function addDevServer(
    pkg: { scripts?: Record<string, string>; devDependencies?: Record<string, string> },
    devServerRange: string
) {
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
        pkg.devDependencies["@spotfire/mods-dev-server"] = devServerRange;
    }
}

async function writeJson(file: string, text: string | null, json: unknown, label: string, result: CodingAgentResult) {
    const next = JSON.stringify(json, null, 4) + "\n";
    if (text !== null && next.replace(/\r\n/g, "\n") === text.replace(/\r\n/g, "\n")) {
        result.unchanged.push(label);
        return;
    }
    await writeFile(file, next);
    result.written.push(label);
}

/**
 * The package.json of a workspace, created if missing: its mods are npm workspaces, so one `npm install` here installs
 * the packages of all of them, and the SDK and the development server (which serves every mod) are here.
 */
async function updateWorkspacePackageJson(
    project: string,
    mods: WorkspaceMod[],
    version: string,
    result: CodingAgentResult,
    packages: PackageSource | null
) {
    const file = path.join(project, "package.json");
    const text = existsSync(file) ? await readFile(file, "utf-8") : null;
    const name = path.basename(project).toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[._-]+/, "") || "mods";
    const pkg = text !== null ? JSON.parse(text) : { name, version: "1.0.0", private: true };
    // npm takes an array; Yarn also an object with `packages`.
    const list: string[] = Array.isArray(pkg.workspaces) ? pkg.workspaces : (pkg.workspaces?.packages ?? []);
    const covered = (folder: string) =>
        list.some((entry) => entry.replace(/\/$/, "") === folder || (entry.endsWith("/*") && entry.slice(0, -2) === path.posix.dirname(folder)));
    const added = mods.map((mod) => mod.folder).filter((folder) => !covered(folder));
    if (Array.isArray(pkg.workspaces) || pkg.workspaces === undefined) {
        pkg.workspaces = [...list, ...added];
    } else {
        pkg.workspaces.packages = [...list, ...added];
    }
    const ranges = packageRanges(version, maxKnownApiVersion());
    addDevServer(pkg, ranges["@spotfire/mods-dev-server"]);
    pkg.scripts.build ??= "npm run build --workspaces --if-present";
    // Here, not only in the mods, so they are on top: the SDK's knowledge, the API index (which reads the action mods
    // API with TypeScript) and the development server's watchers run from this folder.
    const starter = JSON.parse(await readFile(path.join(await sdkFolder(), "templates", "actions", "starter", "package.json"), "utf-8"));
    const own = {
        "@spotfire/mods-sdk": ranges["@spotfire/mods-sdk"],
        "@spotfire/mods-api": ranges["@spotfire/mods-api"],
        typescript: starter.devDependencies.typescript as string,
    };
    for (const [dependency, range] of Object.entries(own)) {
        if (pkg.dependencies?.[dependency] === undefined) {
            pkg.devDependencies[dependency] ??= range;
        }
    }
    pkg.allowScripts = { esbuild: true, ...pkg.allowScripts };
    if (packages) {
        await vendorPackages(project, pkg, packages, result);
    } else {
        result.removed.push(...(await leaveTestRelease(project, pkg, ranges)).removed);
    }
    await writeJson(file, text, pkg, "package.json", result);
}

/**
 * Makes a mod a member of the workspace: drops the development server's scripts from its package.json (the workspace
 * runs the server), points its test-release dependencies at the workspace's `vendor/`, and removes the coding-agent
 * files the SDK wrote when it was a project of its own, unless changed since. An AGENTS.md with notes of the user's keeps
 * only the notes, which clients read for that folder.
 */
async function prepareWorkspaceMod(
    root: string,
    mod: WorkspaceMod,
    packages: PackageSource | null,
    version: string,
    defaultNotes: string,
    result: CodingAgentResult,
    stdout: (message: string) => void
) {
    const dir = path.join(root, mod.folder);
    const label = (rel: string) => `${mod.folder}/${rel}`;
    const file = path.join(dir, "package.json");
    if (existsSync(file)) {
        const text = await readFile(file, "utf-8");
        const pkg = JSON.parse(text);
        for (const [name, command] of Object.entries(SCRIPTS)) {
            if (pkg.scripts?.[name] === command) {
                delete pkg.scripts[name];
            }
        }
        const post: unknown = pkg.scripts?.postinstall;
        if (post === "npm run api-index") {
            delete pkg.scripts.postinstall;
        } else if (typeof post === "string" && post.endsWith(" && npm run api-index")) {
            pkg.scripts.postinstall = post.slice(0, -" && npm run api-index".length);
        }
        // Such as a starter's `"server": "npm run dev --"`.
        for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
            const called = /^npm run (dev(?::[\w-]+)?)(?:\s|$)/.exec(String(command))?.[1];
            if (called && SCRIPTS[called] !== undefined && pkg.scripts[called] === undefined) {
                delete pkg.scripts[name];
            }
        }
        if (packages) {
            const vendor = toPosix(path.relative(dir, path.join(root, "vendor")));
            for (const name of RELEASE_PACKAGES) {
                const section = pkg.dependencies?.[name] !== undefined ? pkg.dependencies : pkg.devDependencies;
                if (typeof section?.[name] === "string") {
                    section[name] = `file:${vendor}/${path.basename(packages.tarballs[name]!)}`;
                }
            }
        } else {
            const ranges = packageRanges(version, maxKnownApiVersion());
            result.removed.push(...(await leaveTestRelease(dir, pkg, ranges)).removed.map(label));
        }
        await writeJson(file, text, pkg, label("package.json"), result);
    }
    const ownVendor = path.join(dir, "vendor");
    if (packages && existsSync(ownVendor)) {
        for (const name of await readdir(ownVendor)) {
            if (RELEASE_TARBALL.test(name)) {
                await rm(path.join(ownVendor, name));
                result.removed.push(label(`vendor/${name}`));
            }
        }
        await removeIfEmpty(ownVendor);
    }

    const record = await readRecord(dir);
    if (!record) {
        return;
    }
    let keepsAgents = false;
    for (const [rel, recorded] of Object.entries(record.files)) {
        const target = path.join(dir, rel);
        if (!existsSync(target) || rel === "CLAUDE.md") {
            continue;
        }
        const text = (await readFile(target, "utf-8")).replace(/\r\n/g, "\n");
        if (rel === "AGENTS.md") {
            const parts = splitAgents(text);
            const notes = parts.notes !== null && parts.notes.trim() !== defaultNotes.trim() ? parts.notes : null;
            if (hash(parts.managed.trimEnd()) !== recorded) {
                keepsAgents = true;
                stdout(`  kept, as you changed it: ${label(rel)}; the workspace's AGENTS.md replaces it, so move what you need into its notes.`);
            } else if (notes !== null) {
                keepsAgents = true;
                await writeFile(target, notes);
                result.written.push(label(rel));
                stdout(`  ${label(rel)} keeps only your notes for this mod.`);
            } else {
                await rm(target);
                result.removed.push(label(rel));
            }
        } else if (hash(text) === recorded) {
            await rm(target);
            result.removed.push(label(rel));
            for (let parent = path.dirname(target); parent !== dir; parent = path.dirname(parent)) {
                if (!(await removeIfEmpty(parent))) {
                    break;
                }
            }
        } else {
            stdout(`  kept, as you changed it: ${label(rel)}`);
        }
    }
    // Claude Code reads a mod's AGENTS.md through its CLAUDE.md, so it stays with an AGENTS.md.
    const claude = path.join(dir, "CLAUDE.md");
    if (!keepsAgents && record.files["CLAUDE.md"] !== undefined && existsSync(claude) && hash(await readFile(claude, "utf-8")) === record.files["CLAUDE.md"]) {
        await rm(claude);
        result.removed.push(label("CLAUDE.md"));
    }
    const mcp = path.join(dir, ".mcp.json");
    if (existsSync(mcp)) {
        const config = JSON.parse(await readFile(mcp, "utf-8"));
        if (config.mcpServers?.spotfire) {
            delete config.mcpServers.spotfire;
            if (Object.keys(config.mcpServers).length === 0 && Object.keys(config).length === 1) {
                await rm(mcp);
                result.removed.push(label(".mcp.json"));
            } else {
                await writeFile(mcp, JSON.stringify(config, null, 4) + "\n");
                result.written.push(label(".mcp.json"));
            }
        }
    }
    await rm(path.join(dir, RECORD_FILE));
    result.removed.push(label(RECORD_FILE));
    await removeIfEmpty(path.join(dir, path.dirname(RECORD_FILE)));
}

/** Removes a folder if it is empty; says whether it did. */
async function removeIfEmpty(folder: string) {
    if (existsSync(folder) && (await readdir(folder)).length === 0) {
        await rm(folder, { recursive: true });
        return true;
    }
    return false;
}

/**
 * Puts the test release's tarballs in the project's `vendor/` (removing older ones of the same packages), points the
 * dependencies at them, and keeps `vendor/` out of git where the project has a .gitignore.
 */
async function vendorPackages(
    project: string,
    pkg: { dependencies?: Record<string, string>; devDependencies: Record<string, string> },
    packages: PackageSource,
    result: CodingAgentResult
) {
    const vendor = path.join(project, "vendor");
    const names = new Set(Object.values(packages.tarballs).map((file) => path.basename(file)));
    let copied = false;
    for (const [name, file] of Object.entries(packages.tarballs)) {
        const base = path.basename(file);
        const target = path.join(vendor, base);
        if (path.resolve(file) !== path.resolve(target)) {
            await mkdir(vendor, { recursive: true });
            await copyFile(file, target);
            copied = true;
        }
        const section = pkg.dependencies?.[name] !== undefined ? pkg.dependencies : pkg.devDependencies;
        section[name] = `file:vendor/${base}`;
    }
    if (existsSync(vendor)) {
        for (const file of await readdir(vendor)) {
            if (RELEASE_TARBALL.test(file) && !names.has(file)) {
                await rm(path.join(vendor, file));
            }
        }
    }
    if (copied) {
        result.written.push(`vendor/ (test release ${packages.label})`);
    }
    const ignore = path.join(project, ".gitignore");
    if (existsSync(ignore)) {
        const text = await readFile(ignore, "utf-8");
        if (!/^\/?vendor\/?\s*$/m.test(text)) {
            await writeFile(ignore, `${text}${text.endsWith("\n") || text === "" ? "" : "\n"}vendor/\n`);
        }
    }
}

/** One line for a project whose coding-agent files are older than the installed SDK, else null. */
export async function outdatedNotice(dir = "."): Promise<string | null> {
    const record = await readRecord(path.resolve(dir));
    const version = await getVersion();
    return record && record.sdkVersion !== version
        ? `The coding-agent files are from @spotfire/mods-sdk ${record.sdkVersion}; ${version} is installed. Run \`npx mods-sdk coding-agent update\`.`
        : null;
}
