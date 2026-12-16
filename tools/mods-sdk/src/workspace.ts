import { spawn } from "child_process";
import { existsSync, readdirSync, statSync } from "fs";
import { mkdir, readdir, readFile, rename, rmdir } from "fs/promises";
import path from "path";
import { RECORD_FILE } from "./coding-agent.js";

/**
 * A project of one mod becomes a workspace when another mod is added in a folder inside it: its mod moves into a
 * sub-folder of its own, and what the mods share stays on top. These stay: the coding-agent files, the packages, the
 * shared BRD.md and TDD.md, and every entry whose name starts with a dot (git, editor and client settings).
 */
const STAYS = new Set(["node_modules", "vendor", "package-lock.json", "AGENTS.md", "CLAUDE.md", "BRD.md", "TDD.md"]);

export function staysOnTop(name: string) {
    return name.startsWith(".") || STAYS.has(name) || name.endsWith(".mods-sdk-new");
}

/** The project a new mod in `target` is added to: a workspace, or a project of one mod that becomes one. */
export interface ProjectAbove {
    root: string;
    workspace: boolean;
}

async function isWorkspace(dir: string) {
    const file = path.join(dir, RECORD_FILE);
    if (!existsSync(file)) {
        return false;
    }
    try {
        return JSON.parse(await readFile(file, "utf-8")).kind === "workspace";
    } catch {
        return false;
    }
}

/**
 * The nearest folder above `target` that is a workspace or a project of one mod, or null for a mod of its own. Throws
 * when `target` is inside a mod of a workspace, or too deep in it for the development server to find.
 */
export async function projectAbove(target: string): Promise<ProjectAbove | null> {
    let mod: string | null = null;
    for (let dir = path.dirname(target); ; dir = path.dirname(dir)) {
        if (await isWorkspace(dir)) {
            if (mod) {
                throw new Error(`${target} is inside the mod in ${mod}: create the new mod in a folder of its own in ${dir}.`);
            }
            if (path.relative(dir, target).split(path.sep).length > 3) {
                throw new Error(`The development server finds mods up to three folders down: create the mod closer to ${dir}.`);
            }
            return { root: dir, workspace: true };
        }
        if (!mod && existsSync(path.join(dir, "mod-manifest.json"))) {
            mod = dir;
        }
        if (path.dirname(dir) === dir) {
            return mod ? { root: mod, workspace: false } : null;
        }
    }
}

const isEmptyFolder = (folder: string) => existsSync(folder) && statSync(folder).isDirectory() && readdirSync(folder).length === 0;

/** The first folder of `p`, relative to `root`. */
const firstFolder = (root: string, p: string) => path.relative(root, path.resolve(root, p)).split(path.sep)[0]!;

/**
 * Checks that a new mod in `target` can be added to the project of one mod in `root`, whose mod moves into `folder`:
 * neither may be in what moves. An empty folder for either, as a failed attempt may leave, is fine.
 */
export function checkNewFolders(root: string, target: string, folder: string) {
    const first = (p: string) => firstFolder(root, p);
    const taken = (p: string) => existsSync(path.join(root, first(p))) && !isEmptyFolder(path.join(root, first(p)));
    if (taken(target)) {
        throw new Error(
            `${path.join(root, first(target))} is part of the mod in ${root}, or stays with the files the mods share: create the new mod in a new folder in ${root}.`
        );
    }
    const within = (inner: string, outer: string) => {
        const rel = path.relative(outer, inner);
        return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
    };
    const existing = path.resolve(root, folder);
    if (!within(existing, root) || existing === root) {
        throw new Error(`--existing-dir must be a folder inside ${root}.`);
    }
    if (within(existing, target) || within(target, existing)) {
        throw new Error(`The new mod and the mod in ${root} need different folders: choose another with --existing-dir.`);
    }
    if (taken(folder)) {
        throw new Error(`${path.join(root, first(folder))} exists already: choose another folder for the mod in ${root} with --existing-dir.`);
    }
}

/** The project's development server CLI (`mcp.js` of mods-dev-server), from its nearest node_modules, if installed. */
function devServerCli(root: string) {
    for (let dir = root; ; dir = path.dirname(dir)) {
        const cli = path.join(dir, "node_modules", "@spotfire", "mods-dev-server", "mcp.js");
        if (existsSync(cli)) {
            return cli;
        }
        if (path.dirname(dir) === dir) {
            return null;
        }
    }
}

function runDevServerCli(root: string, command: "--status" | "--stop") {
    const cli = devServerCli(root);
    if (!cli) {
        return Promise.resolve({ code: 1, output: "" });
    }
    return new Promise<{ code: number; output: string }>((resolve) => {
        const child = spawn(process.execPath, [cli, command, "--root", root], { cwd: root, windowsHide: true });
        let output = "";
        child.stdout.on("data", (chunk) => (output += chunk));
        child.stderr.on("data", (chunk) => (output += chunk));
        child.on("error", () => resolve({ code: 1, output }));
        child.on("close", (code) => resolve({ code: code ?? 1, output }));
    });
}

/** Whether the development server of the project in `root` runs: it holds the mod's files, so they can't move. */
export async function devServerRuns(root: string) {
    const { code, output } = await runDevServerCli(root, "--status");
    return code === 0 && /Development server running/.test(output);
}

export async function stopDevServer(root: string) {
    const { code, output } = await runDevServerCli(root, "--stop");
    if (code !== 0) {
        throw new Error(`Could not stop the development server of ${root}: ${output.trim()}`);
    }
}

/** Windows refuses a rename while another process has the file open, also shortly after it closed it: try again. */
async function renameWithRetry(from: string, to: string) {
    for (let attempt = 1; ; attempt++) {
        try {
            await rename(from, to);
            return;
        } catch (e) {
            const code = (e as NodeJS.ErrnoException).code;
            if (attempt >= 25 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) {
                throw e;
            }
            await new Promise((resolve) => setTimeout(resolve, 200));
        }
    }
}

/**
 * Moves the mod of the project in `root` into its sub-folder `folder`, leaving on top what the mods share and the new
 * mod's folder `target`. When a file can't move, it moves back what did and removes the folders it made; it says what it
 * couldn't move back, if anything.
 */
export async function moveModIntoFolder(root: string, folder: string, target: string): Promise<string[]> {
    const keep = new Set([firstFolder(root, folder), firstFolder(root, target)]);
    const names = (await readdir(root)).filter((name) => !staysOnTop(name) && !keep.has(name));
    const destination = path.join(root, folder);
    const created = await mkdir(destination, { recursive: true });
    const moved: string[] = [];
    try {
        for (const name of names) {
            await renameWithRetry(path.join(root, name), path.join(destination, name));
            moved.push(name);
        }
    } catch (e) {
        const stranded: string[] = [];
        for (const name of moved.reverse()) {
            await renameWithRetry(path.join(destination, name), path.join(root, name)).catch(() => stranded.push(name));
        }
        if (stranded.length === 0 && created) {
            // The folders mkdir made, from the deepest up.
            for (let dir = destination; ; dir = path.dirname(dir)) {
                await rmdir(dir).catch(() => undefined);
                if (path.resolve(dir) === path.resolve(created) || path.dirname(dir) === dir) {
                    break;
                }
            }
        }
        const why = `Could not move the mod in ${root} into ${folder}: ${(e as Error).message}.`;
        throw new Error(
            stranded.length
                ? `${why} These could not be moved back, and are in ${destination}: ${stranded.join(", ")}. Move them back to ${root} by hand.`
                : `${why} Nothing was moved. Stop whatever else uses the mod's files, such as a watcher or an editor's terminal, then try again.`
        );
    }
    return moved;
}
