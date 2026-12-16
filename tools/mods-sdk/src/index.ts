#! /usr/bin/env node

import { Command } from "commander";
import { createTemplate, TemplateType } from "./new-template.js";
import { build } from "./build.js";
import { ModType, getVersion, parseApiVersion, AgentType } from "./utils.js";
import { addScript } from "./add-script.js";
import { addAgent } from "./add-agent.js";
import { addSkill } from "./add-skill.js";
import { addParameter } from "./add-parameter.js";
import { migrate } from "./migrate.js";
import { installCodingAgent } from "./coding-agent.js";

declare module "commander" {
    interface Command {
        quiet(): Command;
    }
}
Command.prototype.quiet = function () {
    return this.option("--quiet", "less info in console output", false);
};

(async () => {
    const version = await getVersion();
    const program = new Command();
    program
        .name("mods-sdk")
        .description("CLI for building Mods")
        .version(version);

    program
        .command("new")
        .argument(
            "<mod-type>",
            "what you want to create: action, agent, skill, ai-plugin, visualization, or gitignore",
            (arg) => assertTemplateType(arg)
        )
        .description("Create a new Mods project based on a template")
        .option(
            "-o --out-dir <path>",
            "the folder in which the project should be created",
            "."
        )
        .option(
            "--api-version <api-version>",
            "the Mods API version to use",
            (arg) => assertValidVersion(arg)
        )
        .option("--no-gitignore", "if no .gitignore file should be created")
        .option(
            "--existing-dir <path>",
            "when the out dir is inside a project of one mod: the folder that mod moves into, to make a workspace of both (default: its id)"
        )
        .quiet()
        .action(exec(createTemplate));

    program
        .command("build")
        .description("Builds the Mod")
        .option(
            "--src <path>",
            "path to the folder containing the source files",
            "src"
        )
        .option(
            "--manifest-path <path>",
            "path to the mod-manifest.json file",
            "mod-manifest.json"
        )
        .option("--env-path <path>", "path to the environment file", "env.d.ts")
        .option("--outdir <path>", "path to the output folder", "build")
        .option("--watch", "start a file watcher", false)
        .option("--debug", "build artifacts unminifed with sourcemaps", false)
        .option(
            "--esbuild-config <path>",
            "path to a file which default exports an esbuild config",
            "esbuild.config.js"
        )
        .quiet()
        .action(exec(build));

    program
        .command("add-script")
        .argument("<id>", "the id of the script")
        .description("add a script to the action mod")
        .option("--name <name>", "the name of the script")
        .option(
            "--read-only",
            "if the script only reads the analysis and returns a result to the AI",
            false
        )
        .option(
            "--scripts <path>",
            "path to the folder containing all scripts",
            "src/scripts"
        )
        .option(
            "--manifest-path <path>",
            "path to the mod-manifest.json file",
            "mod-manifest.json"
        )
        .quiet()
        .action(exec(addScript));

    program
        .command("add-agent")
        .argument("<id>", "the id of the agent")
        .description("add an agent to the action mod")
        .option("--name <name>", "the name of the agent")
        .option("--type <type>", "the type of the agent (marking or visual)", (arg) => assertAgentType(arg), "marking")
        .option(
            "--scripts <path>",
            "path to the folder containing all scripts",
            "src/scripts"
        )
        .option(
            "--manifest-path <path>",
            "path to the mod-manifest.json file",
            "mod-manifest.json"
        )
        .quiet()
        .action(exec(addAgent));

    program
        .command("add-skill")
        .argument("<id>", "the id of the skill")
        .description("add a skill to the action mod")
        .option("--name <name>", "the name of the skill")
        .option(
            "--description <description>",
            "a description of what the skill does"
        )
        .option(
            "--skills-dir <path>",
            "path to the folder containing all skills",
            "skills"
        )
        .option(
            "--manifest-path <path>",
            "path to the mod-manifest.json file",
            "mod-manifest.json"
        )
        .quiet()
        .action(exec(addSkill));

    program
        .command("add-parameter")
        .argument(
            "<script-id>",
            "the id of the script where the parameter should be added"
        )
        .argument("<name>", "the name of the parameter")
        .argument("<type>", "the type of the parameter")
        .option(
            "--manifest-path <path>",
            "path to the mod-manifest.json file",
            "mod-manifest.json"
        )
        .option("--optional", "if the parameter is optional", false)
        .quiet()
        .action(exec(addParameter));

    program
        .command("migrate")
        .argument(
            "<api-version>",
            "the Mods API version to migrate to",
            (arg) => assertValidVersion(arg)
        )
        .description("Migrate a mod project to a new Mods API version")
        .option(
            "--manifest-path <path>",
            "path to the mod-manifest.json file",
            "mod-manifest.json"
        )
        .option(
            "--package-path <path>",
            "path to the package.json file",
            "package.json"
        )
        .option(
            "--scripts <path>",
            "path to the folder containing all scripts",
            "src/scripts"
        )
        .option(
            "--esbuild-config <path>",
            "path to a file which default exports an esbuild config",
            "esbuild.config.js"
        )
        .quiet()
        .action(exec(migrate));

    const codingAgent = program
        .command("coding-agent")
        .description(
            "Set up a mod project, or a workspace of the mods in the folders below, for a coding agent (VS Code agent mode, Claude Code), or update its files to this SDK version"
        )
        .addHelpText(
            "after",
            `
Options of add and update:
  --dir <path>  the project folder (default: the current folder)
  --force       also replace files you changed

Examples:
  npx mods-sdk coding-agent add                       set up the project in this folder
  npx mods-sdk coding-agent update --dir <project>    update a project with this SDK, e.g. a test release
                                                      installed in another folder; then npm install there`
        );
    for (const [name, description] of [
        [
            "add",
            "write AGENTS.md, CLAUDE.md, the project skills, the spotfire MCP server and the development server's scripts; an existing AGENTS.md becomes the project notes. In a folder without a mod-manifest.json, the files are for a workspace of the mods below it",
        ],
        [
            "update",
            "update those files to the installed SDK; files you changed are kept, with the new version next to them",
        ],
    ] as const) {
        codingAgent
            .command(name)
            .description(description)
            .option("--dir <path>", "the project folder", ".")
            .option("--force", "also replace files you changed", false)
            .quiet()
            .action(exec((options) => installCodingAgent(name, options)));
    }

    await program.parseAsync();

    function exec(f: (...args: any[]) => Promise<any>) {
        return async function () {
            try {
                await f(...arguments);
            } catch (e) {
                program.error(e as any);
            }
        };
    }

    function assertTemplateType(arg: TemplateType | string) {
        if (arg === "action") {
            return ModType.Action;
        } else if (arg === "agent") {
            return ModType.Agent;
        } else if (arg === "skill") {
            return ModType.Skill;
        } else if (arg === "ai-plugin") {
            return ModType.AiPlugin;
        } else if (arg === "visualization") {
            return ModType.Visualization;
        } else if (arg === "gitignore") {
            return "gitignore";
        } else {
            program.error(
                `Invalid template type '${arg}'. Possible values are: action, agent, skill, ai-plugin, visualization, or gitignore.`
            );
        }
    }

    function assertValidVersion(arg: string | undefined) {
        if (arg == null) {
            return undefined;
        }

        const result = parseApiVersion(arg);
        if (result.status === "error") {
            program.error(
                `Invalid api version argument, error: ${result.error}`
            );
        } else {
            return arg;
        }
    }

    function assertAgentType(arg: string): AgentType {
        const valid: AgentType[] = ["marking", "visual"];
        if (valid.includes(arg as AgentType)) {
            return arg as AgentType;
        }

        return program.error(
            `Invalid agent type '${arg}'. Possible values are: ${valid.join(", ")}.`
        ) as never;
    }
})();
