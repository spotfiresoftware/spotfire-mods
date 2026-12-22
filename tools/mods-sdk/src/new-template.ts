import colors from "colors/safe.js";
import { existsSync } from "fs";
import { mkdir, readdir, cp, readFile, writeFile } from "fs/promises";
import path from "path";
import readline from "readline/promises";
import { createSkillFolder } from "./add-skill.js";
import { installCodingAgent, kindOfModType, PackageSource, RECORD_FILE, testReleasePackages } from "./coding-agent.js";
import { checkNewFolders, devServerRuns, moveModIntoFolder, projectAbove, stopDevServer } from "./workspace.js";
import {
    ApiVersion,
    ModType,
    QuietOtions,
    capitalize,
    capitalizeBeforeSeparators,
    features,
    formatVersion,
    getDirname,
    getVersion,
    isModType,
    mkStdout,
    packageRanges,
    parseApiVersion,
} from "./utils.js";

interface CreateTemplateOptions {
    outDir: string;
    apiVersion?: string;
    gitignore?: boolean;
    /** When the mod is added to a project of one mod: the folder, inside it, that its mod moves into. */
    existingDir?: string;
}

export type TemplateType = ModType | "gitignore";
async function getTemplateFolder(type: TemplateType) {
    const dirname = await getDirname();
    let typeFolder;
    switch (type) {
        case ModType.Action:
            typeFolder = "actions";
            break;
        case ModType.Visualization:
            typeFolder = "visualizations";
            break;
        case ModType.Agent:
            typeFolder = "agents";
            break;
        case ModType.Skill:
            typeFolder = "skills";
            break;
        case ModType.AiPlugin:
            typeFolder = "ai-plugins";
            break;
        case "gitignore":
            typeFolder = "gitignore";
            break;
    }

    return path.resolve(dirname, "..", "templates", typeFolder);
}

function getDefaultApiVersion(modType: ModType) {
    switch (modType) {
        case ModType.Visualization:
            return "1.3";
        case ModType.Action:
            return ApiVersion.forFeature("ModType").toManifest();
        case ModType.Agent:
            return ApiVersion.forFeature("Agents").toManifest();
        case ModType.Skill:
            return ApiVersion.forFeature("Skills").toManifest();
        case ModType.AiPlugin:
            return ApiVersion.forFeature("ReadOnlyScripts").toManifest();
    }
}

export async function createTemplate(
    type: TemplateType,
    {
        outDir,
        apiVersion,
        gitignore,
        existingDir,
        ...quiet
    }: CreateTemplateOptions & QuietOtions
) {
    const targetFolder = path.resolve(outDir);

    // Never over an existing mod or workspace: that replaced the mod's manifest and package.json with the starter's.
    if (isModType(type)) {
        const manifest = path.join(targetFolder, "mod-manifest.json");
        const isWorkspace = existsSync(path.join(targetFolder, RECORD_FILE))
            && JSON.parse(await readFile(path.join(targetFolder, RECORD_FILE), "utf-8")).kind === "workspace";
        if (existsSync(manifest) || isWorkspace) {
            const what = existsSync(manifest)
                ? `the project of the mod '${JSON.parse(await readFile(manifest, "utf-8")).id}'`
                : "a workspace of mods";
            throw new Error(
                `${targetFolder} is ${what}. To add another mod, give it a folder of its own: ` +
                    `npx mods-sdk new ${kindOfModType(type)} --out-dir <folder>` +
                    (existsSync(manifest) ? "; the existing mod then moves into a sub-folder named after its id (--existing-dir chooses another)." : ".")
            );
        }
    }

    // A mod in a folder inside a project of one mod or a workspace becomes one of the workspace's mods.
    const above = isModType(type) ? await projectAbove(targetFolder) : null;
    if (existingDir !== undefined && (!above || above.workspace)) {
        throw new Error(
            "--existing-dir is for adding a mod in a folder inside a project of one mod, whose mod then moves into that folder."
        );
    }
    // Before anything moves: a test release finds its packages through the package.json that the move replaces.
    const packages = above ? await testReleasePackages() : undefined;
    if (above && !above.workspace && !(await makeWorkspace(above.root, targetFolder, existingDir, quiet))) {
        return;
    }

    const targetFolderExists = existsSync(targetFolder);
    if (!targetFolderExists) {
        await mkdir(targetFolder, { recursive: true });
    }

    if (isModType(type)) {
        const template = "starter";
        await createModTemplate({
            modType: type,
            template,
            targetFolder,
            apiVersion,
            gitignore,
            workspace: above?.root,
            packages,
            ...quiet,
        });
    } else {
        await createGitIgnore({ targetFolder, ...quiet });
    }
}

/**
 * Turns the project of one mod in `root` into a workspace for a new mod in `target`: its mod moves into a sub-folder,
 * by default named after its id, and the files the mods share stay on top. Says whether it did.
 */
async function makeWorkspace(root: string, target: string, existingDir: string | undefined, quiet: QuietOtions) {
    const stdout = mkStdout(quiet);
    const manifest = JSON.parse(await readFile(path.join(root, "mod-manifest.json"), "utf-8"));
    const folder = existingDir ?? (toModId(String(manifest.id ?? "")) || "mod");
    checkNewFolders(root, target, folder);
    const serverRuns = await devServerRuns(root);
    if (serverRuns && quiet.quiet) {
        throw new Error(
            `The development server of ${root} runs and holds the mod's files, which have to move: stop it with ` +
                "`npm run dev:stop` in that folder, then run this again. Nothing was changed."
        );
    }
    if (!quiet.quiet) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        try {
            const yes = await ask(
                rl,
                `❓ ${root} is the project of the mod '${manifest.id}'. To add another mod, its files move into ` +
                    `${path.join(root, folder)}, and the coding-agent files, packages, BRD.md and TDD.md stay on top for both mods.` +
                    (serverRuns
                        ? " Its development server runs and holds the files, so it is stopped first; start it again with `npm run dev` afterwards."
                        : "") +
                    " Continue?"
            );
            if (!yes) {
                return false;
            }
        } finally {
            rl.close();
        }
        if (serverRuns) {
            await stopDevServer(root);
            stdout("⏹️ Stopped the development server.");
        }
    }
    await moveModIntoFolder(root, folder, target);
    stdout(`📦 Moved the mod '${manifest.id}' into ${path.join(root, folder)}.`);
    return true;
}

export async function createGitIgnore({
    targetFolder,
    ...quiet
}: {
    targetFolder: string;
} & QuietOtions) {
    const stdout = mkStdout(quiet);
    const templatesFolder = await getTemplateFolder("gitignore");
    const source = path.join(templatesFolder, "ignorefile");
    const destination = path.join(targetFolder, ".gitignore");
    await cp(source, destination);
    stdout(`🎉 .gitignore file created at ${destination}`);
}

async function createModTemplate({
    apiVersion: _apiVersion,
    modType,
    template,
    targetFolder,
    gitignore,
    workspace,
    packages,
    ...quiet
}: {
    apiVersion?: string;
    gitignore?: boolean;
    modType: ModType;
    template: string;
    targetFolder: string;
    /** The workspace the mod is one of, if any. */
    workspace?: string;
    /** For a workspace: where the `@spotfire` packages come from, found before its mod moved. */
    packages?: PackageSource | null;
} & QuietOtions) {
    const stdout = mkStdout(quiet);
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });
    const templatesFolder = await getTemplateFolder(modType);

    try {
        const starterTemplate = path.resolve(templatesFolder, template);
        const cwd = path.resolve(".");

        const files = await readdir(targetFolder);
        if (files.length > 0 && !quiet.quiet) {
            const wantToContinue = await ask(
                rl,
                "❓ The target folder is not empty. Are you sure you want to continue?"
            );
            if (!wantToContinue) {
                return;
            }
        }

        stdout(`🚧 Creating ${modType} Mods project in ${targetFolder}...`);

        try {
            await cp(starterTemplate, targetFolder, { recursive: true });
        } catch (e) {
            throw new Error(
                `Could not copy templates folder to '${targetFolder}'.\nError: ${JSON.stringify(
                    e
                )}`
            );
        }

        const apiVersion = parseApiVersion(
            _apiVersion ?? getDefaultApiVersion(modType)
        );
        if (apiVersion.status === "error") {
            throw new Error(
                `Unregonized API version, error: ${apiVersion.error}`
            );
        }

        if (
            modType === ModType.Skill &&
            !apiVersion.result.supportsFeature("Skills")
        ) {
            throw new Error(
                `Skills require apiVersion ${formatVersion(
                    features.Skills
                )} or later, was '${apiVersion.result.toManifest()}'.`
            );
        }

        if (
            modType === ModType.AiPlugin &&
            !apiVersion.result.supportsFeature("ReadOnlyScripts")
        ) {
            throw new Error(
                `AI plugins require apiVersion ${formatVersion(
                    features.ReadOnlyScripts
                )} or later, was '${apiVersion.result.toManifest()}'.`
            );
        }

        const ranges = packageRanges(await getVersion(), apiVersion.result);
        const packageJsonpath = path.resolve(targetFolder, "package.json");
        const packageJson = await readFile(packageJsonpath, {
            encoding: "utf8",
        });
        await writeFile(
            packageJsonpath,
            packageJson
                .replace("MODS-SDK-RANGE", ranges["@spotfire/mods-sdk"])
                .replace("MODS-API-RANGE", ranges["@spotfire/mods-api"])
                .replace("MODS-DEV-SERVER-RANGE", ranges["@spotfire/mods-dev-server"]),
            { encoding: "utf-8" }
        );

        const modFolderName = path.basename(targetFolder);
        const modId = toModId(modFolderName);
        const modName = modIdToName(modId);
        const manifestPath = path.join(targetFolder, "mod-manifest.json");
        await replaceInFile(manifestPath, (manifestTemplate) => {
            let manifestJson = manifestTemplate;
            if (!apiVersion.result.supportsFeature("ModType")) {
                manifestJson = manifestJson.replace(
                    `"type": "visualization",`,
                    ""
                );
            }

            if (apiVersion.result.supportsFeature("Esm")) {
                // From apiVersion 2.6 entry points are registered via
                // RegisterEntryPoint, so the manifest no longer stores one.
                manifestJson = manifestJson.replace(
                    /\n[^\n]*"entryPoint":[^\n]*/g,
                    ""
                );
            }

            return manifestJson
                .replace("$MOD-NAME", modName)
                .replace("$MOD-ID", modId)
                .replace("$MOD-API-VERSION", apiVersion.result.toManifest())
                .replaceAll("$SKILL-ID", modId)
                .replaceAll("$SKILL-NAME", modName);
        });

        if (modType === ModType.Skill) {
            await setupSkill({ targetFolder, skillId: modId, skillName: modName });
        }

        if (gitignore) {
            // A workspace's .gitignore covers its mods.
            const ignoreFolder = workspace ?? targetFolder;
            if (!workspace || !existsSync(path.join(workspace, ".gitignore"))) {
                await createGitIgnore({ targetFolder: ignoreFolder, ...quiet });
            }
        }

        // After the .gitignore: a test release adds vendor/ to it.
        if (workspace) {
            await installCodingAgent("add", {
                dir: workspace,
                kind: "workspace",
                packages,
                quiet: true,
            });
        } else {
            await installCodingAgent("new", {
                dir: targetFolder,
                kind: kindOfModType(modType),
                quiet: true,
            });
        }

        stdout("🎉 Template has been successfully created!");
        stdout(
            colors.bold(
                "\n⚠️ Please run the following commands to start developing:"
            )
        );
        const projectFolder = workspace ?? targetFolder;
        if (cwd !== projectFolder) {
            const relativeTarget = path.relative(cwd, projectFolder);
            stdout(colors.bold(colors.yellow(`  cd ${relativeTarget}`)));
        }
        stdout(colors.bold(colors.yellow("  npm install")));
        stdout(colors.bold(colors.yellow("  npm run build")));
        if (workspace) {
            stdout(
                colors.bold(
                    `\nThe mod is one of the workspace ${workspace}: run npm install and npm run dev there, not in the mod's folder. ` +
                        "If its development server runs, restart it (npm run dev:stop, then npm run dev) so that it builds this mod too."
                )
            );
        }
        stdout(colors.bold("\nFor more info please see the README.md file."));
    } finally {
        rl.close();
    }
}

async function replaceInFile(
    filePath: string,
    replaceFunction: (fileContents: string) => string
) {
    const fileContents = await readFile(filePath, "utf-8");
    await writeFile(filePath, replaceFunction(fileContents), "utf-8");
}

/**
 * Finishes the skill template by creating the skill the project is named after. The skill folder is
 * not part of the template since it is named after the skill id and since 'references' and 'assets'
 * start out empty, which a template cannot express.
 *
 * The skill is scaffolded with the same helper as the add-skill command so that the two produce
 * identical skills. The manifest is not written by add-skill though: the template ships it already
 * formatted, and rewriting it here would lose that formatting when prettier is unavailable (which
 * it is when the SDK runs through npx).
 */
async function setupSkill({
    targetFolder,
    skillId,
    skillName,
}: {
    targetFolder: string;
    skillId: string;
    skillName: string;
}) {
    await createSkillFolder({
        skillFolder: path.join(targetFolder, "skills", skillId),
        skillId,
        skillName,
    });

    // A skill contains no code, but the project is a regular action mod project to which scripts
    // and agents can be added later. The build looks for entry points in 'src/scripts', so the
    // folder has to exist for the build to succeed in a project which only contains a skill.
    await mkdir(path.join(targetFolder, "src", "scripts"), { recursive: true });

    await replaceInFile(path.join(targetFolder, "README.md"), (contents) =>
        contents
            .replaceAll("$SKILL-ID", skillId)
            .replaceAll("$SKILL-NAME", skillName)
    );
}

async function ask(rl: readline.Interface, question: string) {
    let answer = "";

    while (answer !== "yes" && answer !== "no") {
        answer = await rl.question(`${question} [yes/no]\n`);

        if (answer !== "yes" && answer !== "no") {
            console.error(
                `Invalid answer '${answer}', please answer 'yes' or 'no'.`
            );
        }
    }

    return answer === "yes";
}

export function toModId(str: string) {
    const space = /\s\s*/g;
    const notValid = /[^A-z0-9- ]/g;
    return str.trim().toLowerCase().replace(notValid, "").replace(space, "-");
}

export function modIdToName(str: string) {
    return capitalize(capitalizeBeforeSeparators(str)).replace(/-/g, " ");
}
