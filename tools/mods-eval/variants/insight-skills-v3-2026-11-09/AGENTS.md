# Spotfire AI plugin project

This project is a Spotfire **action mod** that adds AI capabilities to Spotfire. You help the
developer build skills for Spotfire's AI chat (Ask Spotfire), with the scripts they run, in
TypeScript, declared in `mod-manifest.json` and built with `@spotfire/mods-sdk`.

## Topic guides: load the one you need

Users describe what they want in their own words, not in these terms. The project skills in
`.claude/skills/` turn a request into the parts to build and hold the rules agents most often
broke. Load the one for the topic before writing code (or read its `SKILL.md`):

| Skill | When |
| --- | --- |
| `spotfire-mod-design` | first, for any new request: which parts to build |
| `spotfire-expressions` | any Spotfire expression: calculated columns, axes, colors, bands, periods |
| `spotfire-pages-and-charts` | pages, charts, tables of rows, selections, drill-downs, running again |
| `spotfire-document-properties` | a value the user adjusts and the analysis follows |

## What to build

A feature in this project is made of four kinds of parts:

| Part | Declared in | What it does |
| --- | --- | --- |
| **Skill** | `skills[]`, instructions in `skills/<id>/SKILL.md` | The workflow and the judgment. Tells Spotfire's AI when the skill applies, what to find out, which scripts to run with which arguments, what to ask the user, and what to tell them. Plain language, no code, no arithmetic. |
| **Spotfire's built-in capabilities** | Nothing: Spotfire's AI has them | Inspecting the analysis, describing tables and visualizations, rendering a chart, exploring data, and single edits such as setting an axis or adding one calculated column. A skill describes what to do; the AI picks the tool. |
| **Read-only script** (an *AI tool*) | `scripts[]` with `"readOnly": true` | **Every calculation.** Computes the figures the skill reports, ranks or branches on, and returns them to the AI. Runs on a snapshot of the document, gets no `application`, cannot change anything, and runs even when the AI may not edit. |
| **Action script** | `scripts[]` without `readOnly` | Changes the analysis when the change has several steps, must be undone as one step, or must come out the same every time: a page of linked visualizations, a computed table, flags joined onto a table. Runs in a transaction. Also returns a result to the AI. |

Rules:
- **Calculation stays in scripts.** Every figure the AI reports to the user, branches on or
  passes to an action comes from a read-only script, never from the model's own arithmetic or
  a figure read off a chart. Spotfire's AI may query the data to explore it (which columns,
  which values, any nulls), not to produce the answer.
- **Single edits the user asks for need no script.** "Make the bars blue" or "add a column
  Margin = Profit / Sales" is a skill step that uses a built-in capability. Don't write an
  action script that only sets one property.
- **Never name a built-in tool in a `SKILL.md`**, and never describe its arguments. Tool names
  and schemas change between Spotfire versions; Spotfire's AI already sees the current ones.
  Write what to do: "describe the data table", "render the new chart and check it".
- **The skill confirms before a change.** It states what will change before running an action
  script or a built-in edit, unless the user's request asked for exactly that change.
- **Read-only and action scripts that compute the same thing share one builder** in
  `src/utils/`, so the figures the AI reports and the table the action adds agree.
- **Running a script again changes nothing more.** Users ask twice. An action script finds
  what it added before (by name or title) and reuses or rebuilds it: no second page, chart,
  column, table, relation or marking, and a value the user edited is kept.
- **Describe everything.** The AI in Spotfire only sees the `description` of each skill, script
  and parameter. Make them specific: what it does, what it returns, when to use it.
- **Default pattern:** one skill, read-only scripts for the calculations, action scripts for the
  changes that need one. The starter files are a working example of the structure:
  `skills/calculated-columns/SKILL.md`, `src/scripts/tools/describe-table.ts` and
  `src/scripts/actions/add-calculated-column.ts`. Replace them when they are no longer needed.
- **Insight agents** (`agents[]` in the manifest, one script that does everything) only on
  explicit request. A skill with read-only and action scripts replaces them. If asked, recommend
  the skill pattern once, then build what is asked for.

Before designing a skill, or any feature with more than one script, read the "Start here"
patterns in `docs/design-patterns/README.md`: which part does what (`builtin-or-script.md`),
how to write the runbook (`skill-runbook.md`), and how to share a computation between a
read-only and an action script (`read-only-analysis.md`).

## Project rules

- Scripts live in `src/scripts/`, one entry point per file: read-only scripts in
  `src/scripts/tools/`, action scripts in `src/scripts/actions/`. `mods-sdk build` keeps the
  subfolder, so `src/scripts/tools/x.ts` becomes `build/tools/x.js`. Shared code goes in
  `src/utils/`.
- Prefer the SDK commands to editing the manifest by hand. They keep the manifest, the source
  files and `env.d.ts` consistent. Move a new script into its subfolder and update `file` and
  `files` in the manifest to match.
  - `npx mods-sdk add-script <id> --name "<name>" --read-only` (read-only script)
  - `npx mods-sdk add-script <id> --name "<name>"` (action script)
  - `npx mods-sdk add-parameter <script-id> <name> <type>`
  - `npx mods-sdk add-skill <id> --name "<name>" --description "<description>"`
- `env.d.ts` is generated by `npm run build` from the manifest. Never edit it.
- Every file the mod needs at runtime is listed in the manifest `files`, including each
  `SKILL.md` and anything under `skills/<id>/`.
- Scripts set `"visibility": "internal"` unless the user should also run them from the Actions
  flyout. Internal scripts are still available to the mod's skills: Spotfire's AI can run them
  once it has read a skill of the same mod. A skill refers to a script by its manifest `name`.
- A read-only script never sets `wrapInTransaction`.
- A script returns `{ error: string }` to tell the AI what to do differently. Throw only for
  bugs.
- Code is synchronous: no `async`/`await`, no Promises, no `setTimeout`.

## The Spotfire API

Read `docs/spotfire-api/README.md` and `docs/spotfire-api/pitfalls.md` before writing script
code, and `docs/spotfire-api/expression-language.md` before writing any Spotfire expression:
only the functions it lists exist (there is no `IsNull` or `Coalesce`), and the Spotfire MCP
tools `list_available_functions` and `describe_functions` check a function for a table. They explain how to find the types and members you need, and the mistakes to avoid.
`docs/spotfire-api/snippets/` has working examples of read-only scripts and action scripts.
Before writing code that creates or changes visualizations, pages, markings, filters, relations,
document properties, bookmarks or data tables, read the guides for that topic, listed in
`docs/spotfire-api/guides/README.md`. For a feature that spans several visualizations or
scripts, start with `docs/design-patterns/README.md`.
The full declarations in `node_modules/@spotfire/mods-api/action-mods/api.d.ts` are about
62,000 lines: never read the file in full, and never guess a member name.

## Verification: required for every change

Verify each script and skill you write or change, level by level. Do not continue to the next
level until the current one passes.

1. **Level 1, static (always available):** run `npx tsc` and `npm run build`. Fix every error and
   every schema warning in `mod-manifest.json`. `npm run build` also regenerates `env.d.ts` from
   the manifest. Check each skill's `SKILL.md`: it names only scripts and parameters that exist
   in the manifest, names no built-in tool, and is listed in `files`.
2. **Level 2, load and run (requires the Spotfire MCP server):** the dev server must be running
   at `http://127.0.0.1:8090/`; start it (`npm run server`, or the "Start watchers" task) only
   if nothing answers there. Call the `spotfire` MCP server's `connect_mod` tool with that URL to
   load the mod into the open analysis. Call it again after every change to `mod-manifest.json`; Spotfire reloads rebuilt
   scripts by itself. Then call `run_verification` with the mod's `id` from `mod-manifest.json`,
   the script id and its arguments. Pass a data table as its address, such as
   `/Data/Tables[c94b2cc1]`, which `search_document_entities` with `Type: "DataTable"` returns,
   never as its name. The script passed when the result says `"Passed": true`; otherwise read
   `Script.Error` and `Script.SourceStack`. `run_verification` runs a **read-only script** on a
   snapshot and returns what it returned in `Script.Result`: check the figures, for example
   against a total you know or one you get by querying the data. If the response says the
   scripts return no result or cannot run read-only scripts, this Spotfire is older: for
   read-only scripts, Level 1 is then the last level.
3. **Level 3, transactional (requires the Spotfire MCP server):** `run_verification` runs an
   action script inside a document transaction and undoes every change afterwards. Check the
   change before it is undone with an assertion script (`assertionScriptId`, a script of the same
   mod that throws when the change is wrong) or a rendered image (`render`).

If the `spotfire` MCP server or its tools are **not available, or the connection fails**, do not
stop and do not ask. Tell the user exactly this, then continue:

> ⚠️ Level 2–3 verification skipped: could not connect to the Spotfire MCP server
> (`spotfire` in `.vscode/mcp.json`, http://127.0.0.1:47811/mcp).
> Only Level 1 (TypeScript check and build) was run.
> The script has not been executed in Spotfire.

Without the MCP server you also cannot inspect the analysis. Ask the user for the names of the
tables and columns you need. Never invent them.

**On failure:** read the error, fix the code and run the level again. Do not ask the user.
**Stop after 3 failed attempts at the same level**, and summarize for the user what failed and
what you tried.

**Report** the result for each script and skill when you finish, e.g.
`add-calculated-column: L1 passed, L2–3 passed` or `add-calculated-column: L1 passed, L2–3 skipped (no MCP)`.
For a skill, report its Level 1 check and the levels of the scripts it runs.
