import { describe, expect, test } from "@jest/globals";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { mkdir, realpath, rm, writeFile } from "fs/promises";
import path from "path";
import { createHash } from "crypto";
import { installCodingAgent, outdatedNotice, RECORD_FILE, testReleasePackages } from "../src/coding-agent";
import { createTemplate } from "../src/new-template";
import { ModType, getVersion, maxKnownApiVersion, packageRanges } from "../src/utils";
import { setupProject } from "./test-utils";

const read = (...p: string[]) => readFileSync(path.join(...p), "utf-8").replace(/\r\n/g, "\n");
const hash = (text: string) => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
const SKILL = ".claude/skills/spotfire-mod-design/SKILL.md";

describe("coding-agent", () => {
    test("a new AI plugin gets a short AGENTS.md pointing into the SDK, the skills, the MCP server and the scripts", async () => {
        const project = "tests/testprojects/coding-agent-new";
        await setupProject(project, ModType.AiPlugin);

        const agents = read(project, "AGENTS.md");
        expect(agents).toMatch(/^<!-- Managed by @spotfire\/mods-sdk \d/);
        expect(agents).toContain("node_modules/@spotfire/mods-sdk/knowledge/coding-agent/instructions.md");
        expect(agents).toContain("## Project notes");
        expect(agents.split("\n").length).toBeLessThan(30);
        expect(read(project, "CLAUDE.md")).toContain("@AGENTS.md");
        // Clients read a skill's front matter first: the marker follows it.
        const skill = read(project, SKILL);
        expect(skill.startsWith("---\nname: spotfire-mod-design")).toBeTruthy();
        expect(skill).toContain("<!-- Managed by @spotfire/mods-sdk");
        expect(JSON.parse(read(project, ".mcp.json")).mcpServers.spotfire.args).toEqual([
            "node_modules/@spotfire/mods-dev-server/mcp.js",
            "--attach",
        ]);
        const record = JSON.parse(read(project, RECORD_FILE));
        expect(record).toMatchObject({ sdkVersion: await getVersion(), kind: "ai-plugin" });
        expect(Object.keys(record.files)).toContain(SKILL);

        const again = await installCodingAgent("update", { dir: project, quiet: true });
        expect(again.written).toEqual([]);
        expect(again.kept).toEqual([]);
    });

    test("an update replaces the files nobody changed, keeps the ones the user changed, and keeps the notes", async () => {
        const project = "tests/testprojects/coding-agent-update";
        await setupProject(project, ModType.AiPlugin);
        const recordPath = path.join(project, RECORD_FILE);
        const record = JSON.parse(read(recordPath));

        // As an older SDK wrote it: different content, recorded as such.
        const old = "---\nname: spotfire-expressions\ndescription: old\n---\nold text\n";
        writeFileSync(path.join(project, ".claude/skills/spotfire-expressions/SKILL.md"), old);
        record.files[".claude/skills/spotfire-expressions/SKILL.md"] = hash(old);
        record.files[".claude/skills/retired/SKILL.md"] = hash("retired\n");
        await mkdir(path.join(project, ".claude/skills/retired"), { recursive: true });
        await writeFile(path.join(project, ".claude/skills/retired/SKILL.md"), "retired\n");
        record.sdkVersion = "1.2.0";
        writeFileSync(recordPath, JSON.stringify(record));
        // The user's own changes.
        writeFileSync(path.join(project, SKILL), read(project, SKILL) + "\nMy own rule.\n");
        writeFileSync(path.join(project, "AGENTS.md"), read(project, "AGENTS.md") + "\nWe report in kboe/d.\n");
        const mcp = JSON.parse(read(project, ".mcp.json"));
        mcp.mcpServers.other = { command: "x" };
        writeFileSync(path.join(project, ".mcp.json"), JSON.stringify(mcp));

        expect(await outdatedNotice(project)).toMatch(/from @spotfire\/mods-sdk 1\.2\.0.*coding-agent update/);
        const result = await installCodingAgent("update", { dir: project, quiet: true });

        expect(result.written).toContain(".claude/skills/spotfire-expressions/SKILL.md");
        expect(read(project, ".claude/skills/spotfire-expressions/SKILL.md")).not.toContain("old text");
        expect(result.removed).toEqual([".claude/skills/retired/SKILL.md"]);
        expect(result.kept).toEqual([SKILL]);
        expect(read(project, SKILL)).toContain("My own rule.");
        expect(existsSync(path.join(project, `${SKILL}.mods-sdk-new`))).toBeTruthy();
        expect(read(project, "AGENTS.md")).toContain("We report in kboe/d.");
        expect(JSON.parse(read(project, ".mcp.json")).mcpServers.other).toEqual({ command: "x" });
        expect(await outdatedNotice(project)).toBeNull();

        const forced = await installCodingAgent("update", { dir: project, force: true, quiet: true });
        expect(forced.written).toContain(SKILL);
        expect(read(project, SKILL)).not.toContain("My own rule.");
    });

    test("add on an existing action mod keeps its AGENTS.md as the notes and sets up the development server", async () => {
        const project = "tests/testprojects/coding-agent-add";
        await setupProject(project, ModType.Action);
        // As a project made before the SDK wrote these files.
        for (const f of ["AGENTS.md", "CLAUDE.md", ".mcp.json", RECORD_FILE]) {
            await rm(path.join(project, f), { force: true });
        }
        await rm(path.join(project, ".claude"), { recursive: true, force: true });
        writeFileSync(path.join(project, "AGENTS.md"), "# Our mod\n\nAlways use metric units.\n");
        const pkgPath = path.join(project, "package.json");
        const pkg = JSON.parse(read(pkgPath));
        pkg.devDependencies["@spotfire/mods-dev-server"] = "^1.4.0";
        delete pkg.scripts.dev;
        writeFileSync(pkgPath, JSON.stringify(pkg));

        await installCodingAgent("add", { dir: project, quiet: true });

        const agents = read(project, "AGENTS.md");
        expect(agents).toContain("Spotfire action mod project");
        expect(agents).toMatch(/## Project notes\n\n# Our mod\n\nAlways use metric units\./);
        const updated = JSON.parse(read(pkgPath));
        expect(updated.scripts.dev).toBe("node node_modules/@spotfire/mods-dev-server/dev.js");
        expect(updated.devDependencies["@spotfire/mods-dev-server"]).toBe("^1.5.0");
        expect(JSON.parse(read(project, RECORD_FILE)).kind).toBe("action");
    });

    test("a visualization mod points to the visualization instructions and gets no skills", async () => {
        const project = "tests/testprojects/coding-agent-visualization";
        await setupProject(project, ModType.Visualization);
        expect(read(project, "AGENTS.md")).toContain("knowledge/coding-agent/instructions-visualization.md");
        expect(existsSync(path.join(project, ".claude"))).toBeFalsy();
        expect(existsSync(path.join("knowledge/coding-agent/instructions-visualization.md"))).toBeTruthy();
    });

    test("update in a project without coding-agent files says to add them", async () => {
        const project = "tests/testprojects/coding-agent-none";
        await setupProject(project, ModType.Action);
        await rm(path.join(project, RECORD_FILE));
        await expect(installCodingAgent("update", { dir: project, quiet: true })).rejects.toThrow(/coding-agent add/);
    });

    test("a test release finds its packages in the package.json that installed it; a real release has none", async () => {
        const root = path.resolve("tests/testprojects/release-source");
        await rm(root, { recursive: true, force: true });
        const sdk = path.join(root, "mods-test", "node_modules", "@spotfire", "mods-sdk");
        await mkdir(sdk, { recursive: true });
        await mkdir(path.join(root, "mods-test", "packages"));
        const deps: Record<string, string> = {};
        for (const name of ["sdk", "api", "dev-server"]) {
            await writeFile(path.join(root, "mods-test", "packages", `spotfire-mods-${name}-1.0.0-test2.tgz`), name);
            deps[`@spotfire/mods-${name}`] = `file:packages/spotfire-mods-${name}-1.0.0-test2.tgz`;
        }
        await writeFile(path.join(root, "mods-test", "package.json"), JSON.stringify({ dependencies: deps }));

        await writeFile(path.join(sdk, "package.json"), JSON.stringify({ version: "1.0.0" }));
        expect(await testReleasePackages(sdk)).toBeNull();

        await writeFile(path.join(sdk, "package.json"), JSON.stringify({ version: "1.0.0", spotfireModsTestRelease: "test2" }));
        const source = await testReleasePackages(sdk);
        expect(source?.label).toBe("test2");
        expect(source?.tarballs["@spotfire/mods-dev-server"]).toBe(
            // The real path, as testReleasePackages finds it: on Windows the working folder can start with c:\, not C:\.
            path.join(await realpath(root), "mods-test", "packages", "spotfire-mods-dev-server-1.0.0-test2.tgz")
        );

        // A stamped SDK whose packages are missing says how to install the release, rather than leaving npm to fail.
        delete deps["@spotfire/mods-api"];
        await writeFile(path.join(root, "mods-test", "package.json"), JSON.stringify({ dependencies: deps }));
        await expect(testReleasePackages(sdk)).rejects.toThrow(/test release test2.*no tarball for @spotfire\/mods-api.*install\.ps1/);
    });

    test("with a test release's packages, the project depends on their tarballs in vendor/, moves to the next release's, and leaves them for the registry", async () => {
        const project = "tests/testprojects/coding-agent-vendor";
        await setupProject(project, ModType.AiPlugin);
        const release = async (label: string) => {
            const dir = path.resolve("tests/testprojects/release-" + label);
            await rm(dir, { recursive: true, force: true });
            await mkdir(dir, { recursive: true });
            const tarballs: Record<string, string> = {};
            for (const name of ["sdk", "api", "dev-server"]) {
                tarballs[`@spotfire/mods-${name}`] = path.join(dir, `spotfire-mods-${name}-1.0.0-${label}.tgz`);
                await writeFile(tarballs[`@spotfire/mods-${name}`]!, label);
            }
            return { label, tarballs };
        };
        const deps = () => JSON.parse(read(project, "package.json")).devDependencies;
        writeFileSync(path.join(project, ".gitignore"), "node_modules/");

        const test2 = await installCodingAgent("update", { dir: project, packages: await release("test2"), quiet: true });
        expect(test2.written).toContain("package.json");
        expect(deps()["@spotfire/mods-sdk"]).toBe("file:vendor/spotfire-mods-sdk-1.0.0-test2.tgz");
        expect(deps()["@spotfire/mods-dev-server"]).toBe("file:vendor/spotfire-mods-dev-server-1.0.0-test2.tgz");
        expect(read(project, ".gitignore")).toMatch(/^vendor\/$/m);

        await installCodingAgent("update", { dir: project, packages: await release("test3"), quiet: true });
        expect(deps()["@spotfire/mods-api"]).toBe("file:vendor/spotfire-mods-api-1.0.0-test3.tgz");
        expect(readdirSync(path.join(project, "vendor")).sort()).toEqual([
            "spotfire-mods-api-1.0.0-test3.tgz",
            "spotfire-mods-dev-server-1.0.0-test3.tgz",
            "spotfire-mods-sdk-1.0.0-test3.tgz",
        ]);
        expect(read(project, ".gitignore").match(/^vendor\/$/gm)).toHaveLength(1);

        // The project's own SDK, installed from vendor/, finds the same tarballs: nothing moves.
        const own = Object.fromEntries(
            ["sdk", "api", "dev-server"].map((n) => [`@spotfire/mods-${n}`, path.resolve(project, "vendor", `spotfire-mods-${n}-1.0.0-test3.tgz`)])
        );
        const again = await installCodingAgent("update", { dir: project, packages: { label: "test3", tarballs: own }, quiet: true });
        expect(again.written).toEqual([]);

        // An SDK from the registry moves the project off the tarballs; the .gitignore keeps vendor/.
        const off = await installCodingAgent("update", { dir: project, packages: null, quiet: true });
        expect(deps()).toMatchObject(packageRanges(await getVersion(), maxKnownApiVersion()));
        expect(off.removed).toContain("vendor/spotfire-mods-sdk-1.0.0-test3.tgz");
        expect(existsSync(path.join(project, "vendor"))).toBeFalsy();
        expect(read(project, ".gitignore")).toMatch(/^vendor\/$/m);
    });

    test("a workspace on a test release's tarballs, and its mods, move to the registry with an SDK from the registry", async () => {
        const root = "tests/testprojects/ws-vendor";
        const release = path.resolve("tests/testprojects/ws-vendor-release");
        await rm(root, { recursive: true, force: true });
        await rm(release, { recursive: true, force: true });
        await mkdir(release, { recursive: true });
        const tarballs: Record<string, string> = {};
        for (const name of ["sdk", "api", "dev-server"]) {
            tarballs[`@spotfire/mods-${name}`] = path.join(release, `spotfire-mods-${name}-1.0.0-test.3.tgz`);
            await writeFile(tarballs[`@spotfire/mods-${name}`]!, name);
        }
        await setupProject(path.join(root, "a"), ModType.Action);
        const deps = (...dir: string[]) => JSON.parse(read(root, ...dir, "package.json")).devDependencies;

        await installCodingAgent("add", { dir: root, packages: { label: "test.3", tarballs }, quiet: true });
        expect(deps()["@spotfire/mods-sdk"]).toBe("file:vendor/spotfire-mods-sdk-1.0.0-test.3.tgz");
        expect(deps("a")["@spotfire/mods-api"]).toBe("file:../vendor/spotfire-mods-api-1.0.0-test.3.tgz");

        const off = await installCodingAgent("update", { dir: root, packages: null, quiet: true });
        const registry = packageRanges(await getVersion(), maxKnownApiVersion());
        expect(deps()).toMatchObject(registry);
        expect(deps("a")).toMatchObject(registry);
        expect(off.removed).toContain("vendor/spotfire-mods-api-1.0.0-test.3.tgz");
        expect(existsSync(path.join(root, "vendor"))).toBeFalsy();
    });

    test("a new mod inside a project of one mod moves that mod into a sub-folder; what they share stays on top", async () => {
        const project = "tests/testprojects/ws-single";
        await setupProject(project, ModType.AiPlugin);
        writeFileSync(path.join(project, "AGENTS.md"), read(project, "AGENTS.md") + "\nWe report in kboe/d.\n");
        writeFileSync(path.join(project, "BRD.md"), "# BRD\n");
        await expect(createTemplate(ModType.Visualization, { outDir: path.join(project, "src", "viz"), quiet: true })).rejects.toThrow(
            /part of the mod/
        );
        // In the project's own folder, it would replace the mod's manifest and package.json.
        const manifest = read(project, "mod-manifest.json");
        await expect(createTemplate(ModType.Visualization, { outDir: project, quiet: true })).rejects.toThrow(
            /is the project of the mod 'ws-single'.*new visualization --out-dir <folder>/
        );
        expect(read(project, "mod-manifest.json")).toBe(manifest);

        // A running development server holds the mod's files: an agent (--quiet) is told to stop it, and nothing moves.
        const cli = path.join(project, "node_modules", "@spotfire", "mods-dev-server", "mcp.js");
        await mkdir(path.dirname(cli), { recursive: true });
        writeFileSync(cli, `if (process.argv.includes("--status")) console.log("Development server running for x");`);
        await expect(createTemplate(ModType.Visualization, { outDir: path.join(project, "viz"), quiet: true })).rejects.toThrow(
            /development server .* runs .*npm run dev:stop.*Nothing was changed/
        );
        expect(existsSync(path.join(project, "viz"))).toBeFalsy();
        await rm(path.join(project, "node_modules"), { recursive: true });
        // An empty folder left by an attempt that failed is used.
        await mkdir(path.join(project, "plugin"));

        await createTemplate(ModType.Visualization, { outDir: path.join(project, "viz"), existingDir: "plugin", quiet: true });

        for (const f of ["AGENTS.md", "CLAUDE.md", ".mcp.json", "BRD.md", SKILL, "plugin/mod-manifest.json", "plugin/src", "viz/mod-manifest.json"]) {
            expect(existsSync(path.join(project, f))).toBeTruthy();
        }
        for (const f of ["mod-manifest.json", "src", "plugin/AGENTS.md", "viz/AGENTS.md", "viz/.mcp.json", "viz/.mods-sdk"]) {
            expect(existsSync(path.join(project, f))).toBeFalsy();
        }
        const agents = read(project, "AGENTS.md");
        expect(agents).toContain("knowledge/coding-agent/workspace.md");
        expect(agents).toContain("- `plugin/`: AI plugin (an action mod) `ws-single`; read `node_modules/@spotfire/mods-sdk/knowledge/coding-agent/instructions.md`");
        expect(agents).toContain("- `viz/`: visualization mod `viz`; read `node_modules/@spotfire/mods-sdk/knowledge/coding-agent/instructions-visualization.md`");
        expect(agents).toContain("We report in kboe/d.");
        const pkg = JSON.parse(read(project, "package.json"));
        expect(pkg).toMatchObject({ private: true, workspaces: ["plugin", "viz"], allowScripts: { esbuild: true } });
        expect(pkg.scripts.dev).toBe("node node_modules/@spotfire/mods-dev-server/dev.js");
        expect(pkg.devDependencies["@spotfire/mods-sdk"]).toBe(`^${await getVersion()}`);
        expect(Object.keys(pkg.devDependencies)).toEqual(expect.arrayContaining(["@spotfire/mods-api", "typescript"]));
        // The workspace runs the development server, not its mods.
        for (const mod of ["plugin", "viz"]) {
            const scripts = JSON.parse(read(project, mod, "package.json")).scripts;
            expect(scripts.dev).toBeUndefined();
            expect(scripts.postinstall).toBeUndefined();
            expect(scripts.build).toBe("mods-sdk build");
        }
        // The AI plugin starter's script that ran the mod's own development server.
        expect(JSON.parse(read(project, "plugin", "package.json")).scripts.server).toBeUndefined();
        // The starter's VS Code tasks ran the mod's scripts; the workspace's run its own.
        const commands = JSON.parse(read(project, ".vscode", "tasks.json")).tasks.map((task: { command?: string }) => task.command);
        expect(commands).toEqual(["npm run dev"]);
        expect(existsSync(path.join(project, ".vscode", "tasks.json.mods-sdk-new"))).toBeFalsy();
        // Each mod's manifest gets the schema of its kind; the starter's other settings stay.
        const settings = JSON.parse(read(project, ".vscode", "settings.json"));
        expect(settings["chat.useAgentsMdFile"]).toBe(true);
        expect(settings["json.schemas"]).toEqual([
            { fileMatch: ["/plugin/mod-manifest.json"], url: "./node_modules/@spotfire/mods-api/action-mods/schema.json" },
            { fileMatch: ["/viz/mod-manifest.json"], url: "./node_modules/@spotfire/mods-api/visualization-mods/schema.json" },
        ]);
        expect(JSON.parse(read(project, RECORD_FILE)).kind).toBe("workspace");
        const again = await installCodingAgent("update", { dir: project, quiet: true });
        expect(again.written).toEqual([]);
    });

    test("add in a folder of mod projects makes them a workspace and removes their own coding-agent files", async () => {
        const root = "tests/testprojects/ws-folder";
        await rm(root, { recursive: true, force: true });
        await setupProject(path.join(root, "a"), ModType.Action);
        await setupProject(path.join(root, "mods", "b"), ModType.Visualization);
        const a = path.join(root, "a");
        writeFileSync(path.join(a, "AGENTS.md"), read(a, "AGENTS.md") + "\nAlways use metric units.\n");
        const mcp = JSON.parse(read(a, ".mcp.json"));
        mcp.mcpServers.other = { command: "x" };
        writeFileSync(path.join(a, ".mcp.json"), JSON.stringify(mcp));
        await mkdir(path.join(root, ".vscode"));
        writeFileSync(path.join(root, ".vscode", "tasks.json"), `{ "version": "2.0.0", "tasks": [] }\n`);
        const ownSchema = { fileMatch: ["/data/*.json"], url: "./data.schema.json" };
        writeFileSync(path.join(root, ".vscode", "settings.json"), JSON.stringify({ "editor.tabSize": 2, "json.schemas": [ownSchema] }));

        await installCodingAgent("add", { dir: root, quiet: true });

        expect(read(root, ".vscode", "tasks.json")).toBe(`{ "version": "2.0.0", "tasks": [] }\n`);
        expect(read(root, ".vscode", "tasks.json.mods-sdk-new")).toContain("npm run dev");
        const settings = JSON.parse(read(root, ".vscode", "settings.json"));
        expect(settings["editor.tabSize"]).toBe(2);
        expect(settings["json.schemas"].map((entry: { fileMatch: string[] }) => entry.fileMatch)).toEqual([
            ["/data/*.json"],
            ["/a/mod-manifest.json"],
            ["/mods/b/mod-manifest.json"],
        ]);
        expect(read(root, "AGENTS.md")).toMatch(/`a\/`: action mod `a`[\s\S]*`mods\/b\/`: visualization mod `b`/);
        expect(existsSync(path.join(root, SKILL))).toBeTruthy();
        expect(JSON.parse(read(root, "package.json")).workspaces).toEqual(["a", "mods/b"]);
        // A mod's own notes stay with it, read through its CLAUDE.md; the rest of its coding-agent files go.
        expect(read(a, "AGENTS.md")).toMatch(/^## Project notes\n[\s\S]*Always use metric units\.\n$/);
        expect(existsSync(path.join(a, "CLAUDE.md"))).toBeTruthy();
        expect(JSON.parse(read(a, ".mcp.json")).mcpServers).toEqual({ other: { command: "x" } });
        for (const f of [".claude", ".mods-sdk", "mods/b/AGENTS.md", "mods/b/CLAUDE.md", "mods/b/.mcp.json", "mods/b/.mods-sdk"]) {
            expect(existsSync(path.join(f.startsWith("mods/") ? root : a, f))).toBeFalsy();
        }
        expect(JSON.parse(read(a, "package.json")).scripts["dev:status"]).toBeUndefined();

        // A settings.json with comments, which VS Code allows, is left as it is.
        writeFileSync(path.join(root, ".vscode", "settings.json"), "// mine\n{}\n");
        expect((await installCodingAgent("update", { dir: root, quiet: true })).kept).toContain(".vscode/settings.json");
        expect(read(root, ".vscode", "settings.json")).toBe("// mine\n{}\n");
        expect(read(root, ".vscode", "settings.json.mods-sdk-new")).toContain("/mods/b/mod-manifest.json");
    });

    test("add in an empty folder makes a workspace, to which new adds mods but not inside another mod", async () => {
        const root = "tests/testprojects/ws-empty";
        await rm(root, { recursive: true, force: true });
        await mkdir(root, { recursive: true });

        await installCodingAgent("add", { dir: root, quiet: true });
        expect(read(root, "AGENTS.md")).toContain("There are no mods here yet");
        expect(existsSync(path.join(root, SKILL))).toBeTruthy();
        expect(JSON.parse(read(root, "package.json")).workspaces).toEqual([]);

        await createTemplate(ModType.Skill, { outDir: path.join(root, "first"), quiet: true });
        expect(read(root, "AGENTS.md")).toContain("- `first/`: skill (an action mod) `first`");
        expect(existsSync(path.join(root, SKILL))).toBeTruthy();
        expect(JSON.parse(read(root, "package.json")).workspaces).toEqual(["first"]);
        expect(existsSync(path.join(root, "first", "AGENTS.md"))).toBeFalsy();
        await expect(createTemplate(ModType.Action, { outDir: path.join(root, "first", "nested"), quiet: true })).rejects.toThrow(
            /inside the mod/
        );
        await expect(createTemplate(ModType.Action, { outDir: root, quiet: true })).rejects.toThrow(/is a workspace of mods/);
    });
});
