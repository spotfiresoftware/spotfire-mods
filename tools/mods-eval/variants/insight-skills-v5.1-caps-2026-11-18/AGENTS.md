# Spotfire AI plugin project

This project is a Spotfire **action mod** that adds AI capabilities to Spotfire: skills for Spotfire's AI chat (Ask
Spotfire), with the scripts they run, in TypeScript, declared in `mod-manifest.json` and built with
`@spotfire/mods-sdk`.

## Start with the project skills

Users describe what they want in their own words. The project skills in `.claude/skills/` turn a request into the
parts to build and say which docs to read. Load the one for the topic before writing code (or read its `SKILL.md`):

| Skill | When |
| --- | --- |
| `spotfire-mod-design` | first, for any new request: which parts to build, and which files to read |
| `spotfire-expressions` | any Spotfire expression: calculated columns, axes, colors, bands, periods |
| `spotfire-pages-and-charts` | pages, charts, tables of rows, selections, drill-downs, running again |
| `spotfire-document-properties` | a value the user adjusts and the analysis follows |

## The parts

| Part | Declared in | What it does |
| --- | --- | --- |
| **Skill** | `skills[]`, instructions in `skills/<id>/SKILL.md` | The workflow: when the skill applies, what to find out, which scripts to run with which arguments, what to ask and tell the user. Plain language, no code, no arithmetic. |
| **Read-only script** | `scripts[]` with `"readOnly": true` | **Every calculation** the skill reports or branches on, and every read of the analysis: tables, columns, values, marking, charts. Runs on a snapshot, cannot change anything. |
| **Action script** | `scripts[]` without `readOnly` | **Every change** to the analysis, from one color to a page of linked charts: undone as one step, the same every time. Runs in a transaction. |
| **Spotfire's built-in capabilities** | Nothing: Spotfire's AI has them | **Only what no script can do:** rendering a chart to check it, knowing whether the AI may edit, running the mod's scripts. They change between Spotfire versions. The skill says what to do; the AI picks the tool. |

Rules:
- **Script first.** When a script and a built-in tool or verb can both do a step, the skill runs a script: an action
  script for a change ("make the bars blue" too), a read-only script for a figure or a read. Scripts are deterministic,
  reviewed and tested, so results are reproducible; built-in tools and verbs change between Spotfire versions. Write
  general scripts with parameters, not one per request. **This holds for a skill you change, too:** go through all of
  its steps, also those the request doesn't mention, and give each step a built-in tool or verb does a script wherever
  a script can do it.
- **Calculation stays in scripts.** Every figure the AI reports comes from a read-only script, never from the model's
  arithmetic, a chart or a built-in query.
- **The words are the assistant's.** A script returns figures and facts, never a finished sentence for the user; the
  skill has the assistant write the text from them, so the user can ask for another tone, length or language. A
  required wording (a closed list of recommendations) goes in the skill's references, with the rule for choosing an
  entry. An insight agent's LLM-written text, when you port it, moves to the skill this way, not into a script.
- **Never name a built-in tool in a `SKILL.md`**, or its arguments; write what to do ("render the chart").
- **The skill confirms before a change**, unless the user asked for exactly that change.
- **Scripts that compute the same thing share one builder** in `src/utils/`.
- **Running a script again changes nothing more.** It finds what it added before (by name or title) and reuses or
  rebuilds it: no second page, chart, column, table, relation or marking; a value the user edited is kept.
- **A failure reaches the AI.** A script that cannot do its job returns `{ error: string }` (what to do differently)
  or throws; a Spotfire notification may be added, never instead. A script that only shows a notification looks
  successful to the verify tool (see Verification) and to Spotfire's AI, which then tells the user it worked.
- **Fix the bug everywhere.** When you fix a bug, search the mod's other scripts for the same pattern and fix them
  too, or say why they are fine.
- **Port or retire completely.** When you replace or remove something (an agent, a card, a script), remove its traces
  too: text strings, docs and specs, traceability lists, manifest descriptions, utilities nothing uses any more.
- **No test-only scripts for users.** Remove the assertion and probe scripts you added for verification when you are
  done, or keep them internal with a description that starts "For verification only".
- **Describe everything.** Spotfire's AI only sees the `description` of each skill, script and parameter.
- **Default:** one skill, read-only scripts for the calculations and reads, action scripts for the changes.
- **The starter's example, read once:** `skills/calculated-columns/SKILL.md` runs `src/scripts/tools/describe-table.ts`
  (a read-only script that reads a table's columns) and then `src/scripts/actions/add-calculated-column.ts` (an action
  script that adds the column the user asked for); both are declared in `mod-manifest.json` with
  `"visibility": "internal"`. That is all it contains: copy its structure, don't list its folders again, and replace it
  when no longer needed.
- **Insight agents** (`agents[]`, one script that does everything) only on explicit request.

## Project rules

- Scripts live in `src/scripts/`, one entry point per file: read-only in `src/scripts/tools/`, action in
  `src/scripts/actions/` (built to `build/tools/x.js`, `build/actions/x.js`). Shared code in `src/utils/`.
- Prefer the SDK commands to editing the manifest; move a new script into its subfolder and update `file` to match:
  `npx mods-sdk add-script <id> --name "<name>" [--read-only]`, `npx mods-sdk add-parameter <script-id> <name> <type>`,
  `npx mods-sdk add-skill <id> --name "<name>" --description "<description>"`.
- `env.d.ts` is generated by `npm run build`; never edit it. List every runtime file (each `SKILL.md`) in `files`.
- Scripts set `"visibility": "internal"` unless the user should also run them from the Actions flyout. A skill refers
  to a script by its manifest `name`.
- A read-only script never sets `wrapInTransaction`. Return `{ error: string }` to tell the AI what to do
  differently; throw only for bugs. Code is synchronous: no `async`, Promises or `setTimeout`.

## The Spotfire API

`docs/spotfire-api/README.md` says how to find types and members; `docs/spotfire-api/pitfalls.md` lists the mistakes,
including the names that don't exist. The skill `spotfire-mod-design` says which guide to read for what you build;
the guides' code compiles, so copy it rather than guessing a member. `node_modules/@spotfire/mods-api/action-mods/api.d.ts`
is about 62,000 lines: never read it in full; search it for one name.

## Verification: required for every change

Verify each script and skill you write or change, level by level; don't go on until the current level passes.

The Spotfire MCP server (`spotfire` in `.mcp.json`) has the tools for this. Their names and arguments change
between Spotfire versions, so this project describes them by what they do; find each among the server's tools by its
description:
- **the load tool**: loads the mod into Spotfire from the dev server's URL, or loads it again after a change;
- **the verify tool**: runs one script of a loaded mod with arguments, in a transaction that is undone afterwards; it
  can also run a second script of the same mod (an assertion) before the undo, and render a visualization; it says
  whether the run passed, and returns the script's result, its error and stack, and its console output;
- **the table lookup tool**: finds the analysis's data tables and their addresses (`/Data/Tables[...]`);
- **the query tool**: runs a query on the analysis's data;
- **the function catalog tools**: list and describe the expression functions available for a table.

1. **Level 1, static:** `npx tsc` and `npm run build`; fix every error and manifest warning. Each `SKILL.md` names only
   scripts and parameters in the manifest, no built-in tool, and is listed in `files`. After you change a script's
   parameters in the manifest, run `npm run build` before you read type errors: it regenerates `env.d.ts`, and the
   errors before that are about the old parameters.
2. **Level 2, load and run (Spotfire MCP server):** the development server and its MCP relay are local to this
   project. Each project runs its own, on a free port it picks itself. Other Spotfire development servers or relays on
   the machine, on any port, belong to other projects: never reuse, stop or connect to them. Open the project folder
   in VS Code and run `npm run dev` from it in a visible terminal so the user can see its output, unless that command
   is already running from this project folder. Have the user pair the private URL printed in that terminal in
   Spotfire's Mods development panel; keep the URL and key private. The coding client starts the project's `spotfire`
   MCP server itself; it attaches to this project's development server only. Its tools include the load tool and the
   verify tool. If you don't see them, search your available tools for them by what they do before concluding they're
   missing. If they're still missing once `npm run dev` is running, ask the user to restart the `spotfire` MCP server:
   it may have started before the development server did. Load the mod with the load tool from the server URL printed
   in that terminal, without the `#key=...` fragment (`http://127.0.0.1:<port>/`), again after every manifest
   change. Then run the script with the verify tool: the mod's `id`, the script id and its arguments; pass a data
   table as its address (from the table lookup tool), never its name. When it didn't pass, read the error, its stack
   and any source-map warning or error. For a **read-only script**, check the figures it returned against a total you
   know or one from the query tool.
3. **Level 3, transactional:** the verify tool runs an action script in a transaction and undoes it. Check the change
   before it is undone with an assertion script (a script of the same mod that throws when the change is wrong) or a
   rendered image of the visualization. Call it as the skill will: with the defaults and empty values a skill passes
   (0, ""), not only hand-picked ones, and check a second run with other arguments in the same assertion; one call on
   hand-picked arguments hides bugs.

If the `spotfire` MCP server is **not available or the connection fails**, don't stop; tell the user:

> ⚠️ Level 2–3 verification skipped: could not connect to the Spotfire MCP server
> (`spotfire` in `.mcp.json`).
> Only Level 1 (TypeScript check and build) was run.
> The script has not been executed in Spotfire.

Then ask for the table and column names you need; never invent them.

**On failure** fix the code and run the level again; **stop after 3 failed attempts at the same level** and summarize
what failed. **Report** each script and skill, e.g. `describe-table: L1 passed, L2–3 passed`.
