# My AI Plugin Mod

This is an action mod that makes an *AI plugin*: a skill that tells the AI what to do, together with the scripts it uses to do it. As an example it adds calculated columns that the user asks for. Replace it with your own skill and scripts.

Part|Kind|Purpose
---|---|---
calculated-columns|Skill|Tells the AI how to add a calculated column: describe the table first, then add the column.
describe-table|Read-only script|Lists the columns of a data table. It only reads the analysis and returns its result to the AI.
add-calculated-column|Script|Adds a calculated column to a data table. It changes the analysis, so the user can undo it.

## How an AI plugin works

- **The skill holds the instructions.** It is declared in the `skills` array of `mod-manifest.json`, and its instructions live in `skills/<id>/SKILL.md`. The skill's `description` is what the AI sees when it decides whether the skill applies.
- **A read-only script lets the AI look at the analysis.** A script listed under `readOnlyScripts` runs on a snapshot of the analysis: it can read the document but not change it, and it gets no `application`. Whatever it returns is passed to the AI, so the AI can run it whenever it needs to know something.
- **A script under `scripts` changes the analysis.** The AI runs it when the user asks for it or the skill says to. Its result is passed to the AI as well.
- **The scripts are internal.** A read-only script is internal unless it declares `"visibility": "public"`; the script under `scripts` declares `"visibility": "internal"`, so it is not offered as an action in the user interface. The AI can use internal scripts once it has read a skill of this mod. Make a read-only script public only when it serves questions users ask without a skill of the mod: each public one is offered to the AI in every conversation.
- **A script can always return `{ error: string }`** to tell the AI what to do differently, for example to fix an expression and try again.

Each script states the type of its result with `RegisterEntryPoint<Parameters, Result>(...)`. The parameters type is generated from the manifest by `npm run build`, while the result type is declared in the script itself.

Read-only scripts and returning a result to the AI require apiVersion 2.8 or later.

## Adding more scripts and skills

```sh
npx mods-sdk add-script my-question --name "My question" --read-only # Adds a read-only script.
npx mods-sdk add-script my-change --name "My change"                 # Adds a script that changes the analysis.
npx mods-sdk add-skill my-skill --name "My skill"                    # Adds a skill.
```

Add a `description` to each new script and its parameters in the manifest, since that is how the AI knows what they do. Run `npm run build` afterwards to bundle the new entry points and regenerate the manifest types.

## Developing with an AI coding agent

The project is set up for an AI coding agent, such as GitHub Copilot in agent mode or Claude Code. `AGENTS.md` tells the agent where its instructions are: they ship with the mods SDK, in `node_modules/@spotfire/mods-sdk/knowledge/coding-agent/`, and are updated with it. Put what the agent should know about this project in the "Project notes" section of `AGENTS.md`; after updating the SDK, run `npx mods-sdk coding-agent update` to update the agent's files in the project. For a new or changed feature, the agent first connects to Spotfire (below) and looks at your analysis's tables and columns, then asks what only you can define, such as a business term or rule, offering what it found as choices. Before writing code, it keeps two short documents at the project root: `BRD.md`, your requirements in your words, and `TDD.md`, how they are built, including the data each script needs. Review them; they are not part of the mod. The project skills in `.claude/skills/` turn a request into the parts to build and say which docs to read for it. The docs ship with the mods SDK, in `node_modules/@spotfire/mods-sdk/knowledge/`, so they match the SDK version and are updated with it: `spotfire-api/` helps the agent find its way in the API, with snippets and guides per topic, and `design-patterns/` shows how to design features that span several scripts or visualizations. `npm install` generates the API index in `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/index/`.

The agent always verifies its code with `tsc` and `npm run build` (Level 1). To see your analysis and to run the code in Spotfire (Level 2–3), it uses the Spotfire MCP server:

The development server and its MCP relay are local to this project: each project runs its own, on port 8090 when it is free and on another free port otherwise. Development servers or relays already running for other projects, on any port, don't count; this project needs its own.

1. The agent starts `npm run dev` from the project folder when it needs Spotfire, in a background terminal; you can also run it yourself in a terminal in the project folder. `npm run dev:status` tells you whether it is running.
2. In Spotfire, with the analysis open: **Tools > Development > Mods development**, paste the private connection URL printed in that terminal into **Development server URL** and click **Connect**; `npm run dev` also puts it on the clipboard. Keep the URL and its key private. If it has expired or you can't find the terminal, `npm run dev:pair` prints a new one.
3. The coding agent's MCP client starts the configured `spotfire` MCP server; in VS Code, allow it to start if prompted. It attaches to this project's development server only, whenever that server runs, including after it restarts; it does not start another. The agent loads the mod with `connect_mod`, using the server URL printed in the terminal **without** the key after the `#`, and runs its scripts with `run_verification`, which undoes their changes.

The development command starts the build and TypeScript watchers and a single server for the mod and MCP. `npm run server` is an alias for it. Stop it with Ctrl+C, or from any terminal with `npm run dev:stop`. The MCP client attaches to that server; it does not start another. Other coding agents can run `node node_modules/@spotfire/mods-dev-server/mcp.js --attach` with the project as the working directory.

The agent gets Spotfire's read-only tools and the tools to load and verify the mod. It can also test a skill end to end by asking Spotfire's assistant (`ask_spotfire`), when your Spotfire can undo that: the assistant's changes stay in the analysis while the agent inspects them, and are undone when the test ends; the terminal tells you while a test is open (don't edit the analysis meanwhile; press K to keep the changes). Other tools that change your analysis for good are offered only when you start the server with `npm run dev -- --allow-changes`; the terminal logs every such call.

Without the MCP server the agent runs Level 1 only, and tells you that Level 2–3 was skipped.

### Troubleshooting the development server

| What you see | What to do |
| --- | --- |
| `A development server is already running for this project (PID …, http://…)` | It runs in another terminal or window. Use that one, or run `npm run dev:stop` and start again. |
| You closed or lost the terminal | `npm run dev:status` shows whether the server still runs and where; `npm run dev:stop` stops it. |
| The pairing URL expired, or Spotfire says pairing was refused | Press R in the development terminal, or run `npm run dev:pair`. Each URL works once and for five minutes. |
| Spotfire says another analysis is connected | Disconnect the other analysis in Spotfire first. |
| The agent has no Spotfire tools | Check `npm run dev:status`. The tools appear within a second of the server starting; if they don't, restart the `spotfire` MCP server (**MCP: List Servers** → `spotfire` → **Restart Server**). |
| Spotfire connected to the wrong project | Each project prints its own URL. Disconnect, and pair with the URL from this project's terminal or `npm run dev:pair`. |

## Getting started

To develop you need to have [Node.js](https://nodejs.org/en) installed.
The recommended IDE for developing Spotfire mods is [Visual Studio Code](https://code.visualstudio.com/).

Before you can start developing run the following commands in this folder:

```sh
npm install # Install dependencies.
npm run build # Builds the mod and generates types from the manifest.
```

Run `npm run dev` to start the server and two watchers:
- the [TypeScript](https://www.typescriptlang.org/) typechecker, which makes sure you are using the API in a type-safe manner.
- a build watcher, which automatically transforms the TypeScript files found in the `src/scripts` folder into JavaScript files which are output in the `build` folder.
Your mod will be rebuilt when any TypeScript file is changed or when the mod manifest changes.
Without MCP, use the **Start watchers with standalone server** task or `npm run server:standalone` instead.

To build outside of Visual Studio Code run:

```sh
npm run build # Builds a minimized version of the mod.
npm run build:dev # Starts a file watcher and builds an unminimized version of the mod, including source maps.
```

In this template you will find the following files and directories:

File/Directory Name | Explanation
---|---
AGENTS.md, CLAUDE.md|Instructions for an AI coding agent, such as GitHub Copilot or Claude Code, that helps you develop the mod.
.claude/skills/|Project skills for the coding agent: from a request to the parts to build and the docs to read; expressions; pages, charts and selections; document properties.
.mcp.json|Registers the Spotfire MCP server for the AI coding agent, such as GitHub Copilot in Visual Studio Code or Claude Code.
skills/calculated-columns/SKILL.md|The instructions the AI follows when it uses the skill.
src/scripts/|Contains the entry points for each of the scripts defined in your manifest, also in subfolders. To share code between them define a function in a folder such as src/utils/ and import it.
src/scripts/tools/describe-table.ts|The read-only script.
src/scripts/actions/add-calculated-column.ts|The script that changes the analysis.
build/|Contains a bundled result (and possibly source maps) for each entry point found in src/scripts/.
.vscode/|Contains files which make the development experience in Visual Studio Code seamless. This includes development tasks, debugging configuration, and IntelliSense support for the mods JSON schema.
mod-manifest.json|Declares the mod's `skills`, its `scripts` and the `files` they consist of. For more information on the manifest file see the documentation website.
package.json|Defines the npm dependencies of your project as well as a set of scripts used during development.
tsconfig.json|Contains the TypeScript configuration for this project.
