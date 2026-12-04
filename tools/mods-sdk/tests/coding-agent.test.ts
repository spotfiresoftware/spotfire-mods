import { describe, expect, test } from "@jest/globals";
import { existsSync, readFileSync, writeFileSync } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import path from "path";
import { createHash } from "crypto";
import { installCodingAgent, outdatedNotice, RECORD_FILE } from "../src/coding-agent";
import { ModType, getVersion } from "../src/utils";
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
});
