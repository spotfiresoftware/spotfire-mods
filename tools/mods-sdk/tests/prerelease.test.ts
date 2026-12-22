import { beforeAll, describe, expect, jest, test } from "@jest/globals";
import { readFileSync, writeFileSync } from "fs";
import { mkdir, rm } from "fs/promises";
import path from "path";
import * as utils from "../src/utils";
import { ModType } from "../src/utils";

// The verbs as a prerelease of the SDK, as published under the `preview` tag: the SDK's version comes from its
// package.json, so getVersion is replaced before the modules that use it are loaded.
const VERSION = "1.4.0-preview.2";
let createTemplate: typeof import("../src/new-template").createTemplate;
let installCodingAgent: typeof import("../src/coding-agent").installCodingAgent;
let migrate: typeof import("../src/migrate").migrate;
beforeAll(async () => {
    jest.unstable_mockModule("../src/utils", () => ({ ...utils, getVersion: async () => VERSION }));
    ({ createTemplate } = await import("../src/new-template"));
    ({ installCodingAgent } = await import("../src/coding-agent"));
    ({ migrate } = await import("../src/migrate"));
});

const devDependencies = (...p: string[]) => JSON.parse(readFileSync(path.join(...p, "package.json"), "utf-8")).devDependencies;
/** A plain range never matches a prerelease, so with a prerelease SDK the others get -0 lower bounds. */
const PRERELEASE_RANGES = {
    "@spotfire/mods-sdk": `^${VERSION}`,
    "@spotfire/mods-api": "~2.8.0-0",
    "@spotfire/mods-dev-server": "^1.5.0-0",
};

async function create(type: ModType, folder: string) {
    await rm(folder, { recursive: true, force: true });
    await createTemplate(type, { outDir: folder, quiet: true });
}

describe("a prerelease of the SDK", () => {
    test("new writes ranges that match the prereleases published with it, for every mod type", async () => {
        for (const type of Object.values(ModType)) {
            const folder = `tests/testprojects/prerelease-new-${type.toLowerCase()}`;
            await create(type, folder);
            // Each mod type at its own default apiVersion, e.g. ~2.8.0-0 for an AI plugin, ~1.3.0-0 for a visualization.
            expect(devDependencies(folder)).toMatchObject({ ...PRERELEASE_RANGES, "@spotfire/mods-api": expect.stringMatching(/^~\d+\.\d+\.0-0$/) });
        }
    });

    test("coding-agent add raises an older development server, and a workspace gets the same ranges", async () => {
        const project = "tests/testprojects/prerelease-add";
        await create(ModType.Action, project);
        const pkg = JSON.parse(readFileSync(path.join(project, "package.json"), "utf-8"));
        pkg.devDependencies["@spotfire/mods-dev-server"] = "^1.4.0";
        writeFileSync(path.join(project, "package.json"), JSON.stringify(pkg));
        await installCodingAgent("add", { dir: project, quiet: true });
        expect(devDependencies(project)["@spotfire/mods-dev-server"]).toBe("^1.5.0-0");

        const root = "tests/testprojects/prerelease-workspace";
        await rm(root, { recursive: true, force: true });
        await mkdir(root, { recursive: true });
        await installCodingAgent("add", { dir: root, quiet: true });
        expect(devDependencies(root)).toMatchObject(PRERELEASE_RANGES);
    });

    test("migrate writes a -0 lower bound for the target mods-api", async () => {
        const project = "tests/testprojects/prerelease-migrate";
        await create(ModType.Action, project);
        await migrate("2.6", {
            manifestPath: path.join(project, "mod-manifest.json"),
            packagePath: path.join(project, "package.json"),
            scripts: path.join(project, "src", "scripts"),
            esbuildConfig: path.join(project, "esbuild.config.js"),
            quiet: true,
        });
        expect(devDependencies(project)).toMatchObject({
            "@spotfire/mods-sdk": `^${VERSION}`,
            "@spotfire/mods-api": "~2.6.0-0",
        });
    });
});
