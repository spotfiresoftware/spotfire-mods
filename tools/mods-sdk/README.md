<p align="center">
Spotfire Mods SDK (@spotfire/mods-sdk)
<br>
<a href="https://spotfiresoftware.github.io/spotfire-mods/">Documentation</a> |
<a href="https://spotfiresoftware.github.io/spotfire-mods/docs/getting-started/">Getting started</a>
</p>

[![NPM version][npm-image]][npm-url]

The Spotfire Mods SDK is a CLI tool for creating, building, and developing Spotfire Mods.
To run the tool [Node.js](https://nodejs.org/) version 22 or greater is required.

### Versions

Releases are published under the `latest` tag. Previews of the next release, for trying features before they are
released, are published under the `preview` tag as `X.Y.Z-preview.N`, together with previews of `@spotfire/mods-api`
and `@spotfire/mods-dev-server` with the same N:

```sh
npx @spotfire/mods-sdk@preview new ai-plugin --out-dir my-plugin
```

A project made by a preview depends on the previews of these packages, and `npm update` moves it to the release once
that is published. Some features of a preview need a Spotfire version that isn't released yet either.

### Commands

Below is a partial list of the available commands and some of their options.
For a complete list of commands run:

```sh
npx @spotfire/mods-sdk --help
```

For up-to-date information and help regarding a specific command run:

```sh
npx @spotfire/mods-sdk <command> --help
```

#### new

```sh
npx @spotfire/mods-sdk new [action|agent|skill|ai-plugin|visualization]
```

Creates a new mod of the specified type in the current folder using the starter template.
This command sets up the project in such a way that it can be built by the build command, and for a coding agent (see `coding-agent`).

| Option                    | Description                                 |
| ------------------------- | ------------------------------------------- |
| --out-dir \<path\>        | Creates the mod in the specified directory. |
| --api-version \<version\> | The version of the mods API to use.         |
| --existing-dir \<path\>   | See "Several mods in one workspace" below.  |

##### Several mods in one workspace

A mod created in a folder inside a workspace (a folder set up by `coding-agent add` without a `mod-manifest.json` of
its own) becomes one of the workspace's mods. A mod created in a folder inside a project of one mod makes that project
a workspace: its mod moves into a sub-folder named after its id (`--existing-dir` chooses another), and these stay at
the top for both mods: `AGENTS.md`, `CLAUDE.md`, `BRD.md`, `TDD.md`, `node_modules`, `vendor`, `package-lock.json` and
every file or folder whose name starts with a dot (such as `.claude`, `.mcp.json`, `.mods-sdk`, `.vscode`, `.git`).
`new` asks before it moves anything, unless `--quiet` is given. Windows can't move files the mod's development server
holds: if it runs, `new` offers to stop it, and with `--quiet` stops with an error before changing anything. If a file
can't move all the same, `new` moves back what it moved.

In a workspace, the mods are [npm workspaces](https://docs.npmjs.com/cli/using-npm/workspaces) of the top-level
`package.json`: `npm install`, `npm run build` (every mod) and `npm run dev` (one development server for every mod,
with a build and type-check watcher per mod) run at the top; a mod's own `npm run build` and `npx tsc` run in its
folder. The coding-agent files are for the workspace (see `coding-agent`).

#### build

```sh
npx @spotfire/mods-sdk build
```

Builds the current mod by generating the relevant TypeScript typings and by bundling the source files.
The default values for the option are set up to match the structure produced by the new command.

For action mods every file in `src/scripts` is an entry point, also in subfolders, which are kept in the output: `src/scripts/my-script.ts` is bundled to `build/my-script.js` and `src/scripts/agents/my-agent.ts` to `build/agents/my-agent.js`. Code shared between entry points belongs outside `src/scripts`, e.g. in `src/utils`.

This command is run as part of the default Visual Studio Code build target and is made available in the default package.json file as the `build` and `build:dev` scripts.

| Option  | Description                                                                             |
| ------- | --------------------------------------------------------------------------------------- |
| --watch | Starts a file watcher which rebuilds the mod when its source files change.              |
| --debug | Produces artifacts unminifed with source maps, inline in scripts so Spotfire can map their stacks (unless overridden by esbuild.config.js). |

#### add-script

```sh
npx @spotfire/mods-sdk add-script <script-id> --name "Name of the script"
```

Adds a script to the current action mod project with the specified id and name (if provided).
The script will be added to the manifest.json and a source file will be created.

| Option      | Description                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| --name      | The name of the script.                                                                                                                                            |
| --read-only | Lists the script under `readOnlyScripts`: it runs on a snapshot of the analysis, cannot change it, and returns a result to the AI that runs it. It is internal unless you set `"visibility": "public"`. Requires apiVersion 2.8 or later. |

#### add-skill

```sh
npx @spotfire/mods-sdk add-skill <id>
```

Adds a skill to the current action mod project with the specified id. Only supported for action mods.

The command creates the skill folder `skills/<id>/` containing a `SKILL.md` file where the skill instructions should be written, along with empty `references/` and `assets/` folders for resources that are loaded on demand. `SKILL.md` is added to the manifest `files` list and the skill is registered in the manifest `skills` list. The skill uses the mod icon by default; add an optional `icon` field to the skill entry to override it.

| Option                        | Description                                                          | Default              |
| ----------------------------- | -------------------------------------------------------------------- | -------------------- |
| --name \<name\>               | The display name of the skill. Defaults to the id if not provided.   |                      |
| --description \<description\> | A description of what the skill does.                                |                      |
| --skills-dir \<path\>         | Path to the folder where skill assets are placed.                    | `skills`             |
| --manifest-path \<path\>      | Path to the mod-manifest.json file.                                  | `mod-manifest.json`  |

#### migrate

```sh
npx @spotfire/mods-sdk migrate <api-version>
```

Migrates the current mod project to the specified Mods API version.
The command updates the `apiVersion` in the manifest, sets `@spotfire/mods-api` to a matching range and bumps `@spotfire/mods-sdk` to the running version in package.json.
Breaking changes that can be applied automatically are applied; anything that needs manual attention is printed as a warning.

Migrating to 2.6 removes the `entryPoint` field from the scripts and agents in the manifest (entry points are registered by calling `RegisterEntryPoint` in the script instead) and renames the generated parameters interface in the script sources, since it is now derived from the script id.

Run `npm install` and `npm run build` after migrating.

| Option                    | Description                                                | Default             |
| ------------------------- | ---------------------------------------------------------- | ------------------- |
| --manifest-path \<path\>  | Path to the mod-manifest.json file.                        | `mod-manifest.json` |
| --package-path \<path\>   | Path to the package.json file.                             | `package.json`      |
| --scripts \<path\>        | Path to the folder containing all scripts.                 | `src/scripts`       |
| --esbuild-config \<path\> | Path to a file which default exports an esbuild config.    | `esbuild.config.js` |

#### coding-agent

```sh
npx @spotfire/mods-sdk coding-agent add
npx @spotfire/mods-sdk coding-agent update
```

Sets up a mod project for a coding agent (VS Code agent mode, Claude Code), or updates it to the installed SDK. The
agent's instructions ship in this package, in `knowledge/coding-agent/`, and are updated with it; the project gets:

- `AGENTS.md`: what the project is and where the instructions are, managed by the SDK above `## Project notes`; the
  notes below that heading are yours and are never changed. `add` keeps an existing `AGENTS.md` as the notes.
- `CLAUDE.md`, the project skills in `.claude/skills/` (action mods), and the `spotfire` server in `.mcp.json` (other
  servers there are kept).
- The development server's scripts (`dev`, `dev:status`, `dev:pair`, `dev:stop`, `api-index`) and dependency in
  `package.json`.

What was written is recorded in `.mods-sdk/coding-agent.json`. `update` replaces only the files nobody changed since;
a changed file is kept, and the new version is saved next to it as `<file>.mods-sdk-new`. `npm install` says when the
files are older than the installed SDK.

In a folder without a `mod-manifest.json`, even an empty one, `add` sets up a workspace of the mods found below it (up
to three folders down, as the development server finds them; see "Several mods in one workspace" under `new`):
`AGENTS.md` lists each mod with the instructions for its kind and points to `knowledge/coding-agent/workspace.md`, the
skills are those of the kinds of mod in it (an empty workspace gets the action mods' skills, to plan with), and
`package.json` (created if missing) lists the mods in `workspaces` and
gets the SDK and the development server. `.vscode/tasks.json` gets one task, "Start development", which runs
`npm run dev`; a starter's tasks, which run a mod's scripts, are replaced. In `.vscode/settings.json`, each mod's
`mod-manifest.json` gets the schema of its kind (action or visualization mods); the other settings stay. A mod that was a project of its own loses the development server's scripts
and the coding-agent files the SDK wrote there, unless changed since; its `AGENTS.md` keeps only its notes, if it has
any. Run `update` after adding or removing a mod by hand, so `AGENTS.md` lists it.

A test release of the SDK (built by `tools/release/make-test-release.mjs`, which sets `spotfireModsTestRelease` in its
`package.json`) also copies the release's packages into the project's `vendor/` and points the `@spotfire`
dependencies at them, in `new` too; it takes them from the `file:` dependencies of the folder it is installed in.
Its packages are prereleases with the release's label, such as 1.4.0-test.25. An SDK from the registry moves a project
off a test release's packages, in `coding-agent add|update` and `migrate`: the `@spotfire` dependencies get registry
ranges and the tarballs in `vendor/` are removed.

| Option           | Description                         | Default |
| ---------------- | ----------------------------------- | ------- |
| --dir \<path\>   | The project folder.                 | `.`     |
| --force          | Also replace the files you changed. | `false` |

[npm-url]: https://www.npmjs.com/package/@spotfire/mods-sdk
[npm-image]: https://img.shields.io/npm/v/gulp.svg?style=flat-square
