# Instructions for coding agents in a workspace of Spotfire mods

These instructions ship with `@spotfire/mods-sdk` and are updated with it. A workspace is a folder of several mods,
each a project of its own in a sub-folder (with its `mod-manifest.json`, `package.json` and `src/`), up to three
folders down. The workspace's `AGENTS.md` lists the mods, says which instructions belong to each mod's kind, and holds
the user's notes; where the notes differ from these instructions, follow the notes. Before you work on a mod, read the
instructions for its kind and follow them, with the differences below.

## Where to run what

- **The workspace folder** (the top level, with `AGENTS.md`) is the "project folder" of the instructions for what the
  mods share: `npm install`, `npm run dev` (also with `-- --allow-changes`), `npm run dev:status`, `npm run dev:pair`
  and `npm run dev:stop`. Run them there, never in a mod's folder. One development server serves every mod; while it
  runs it also builds and type-checks each of them, and `npm run dev:status` lists the URL of each.
- **A mod's folder** is "the project" for everything about that mod: run `npx tsc`, `npm run build` and the SDK
  commands that change a mod (`npx mods-sdk add-script`, `add-skill`, `add-agent`, `add-parameter`) in the mod's
  folder. Paths in the instructions and the project skills, such as `mod-manifest.json` or `src/scripts/`, are in the
  mod's folder; paths into `node_modules/` are in the workspace folder. `npm run build` in the workspace folder builds
  every mod.
- Never create a mod or other files of a mod in another mod's folder.

## Spotfire

- Pair once for the workspace, as the instructions say.
- `connect_mod` takes the URL of the mod, `http://127.0.0.1:<port>/<folder>/` (from `npm run dev:status`), never with
  the key after the `#`. The server's own URL lists the mods instead of serving one. Connect and verify each mod you
  changed.

## Mods that work together

The mods of a workspace share the analysis, not code: an action mod's script can add a visualization mod of the
workspace to a page and map its axes, for example to draw what a skill computed with the workspace's own visualization.

- **Find the visualization mod in the analysis:** `document.ModManager.GetVisualizationModsIncludingPinned()` lists
  the visualization mods the analysis has (also one loaded with `connect_mod`) and those the user pinned, and needs no
  capability. Match its `Id` to the `id` in the visualization mod's manifest and take the highest `Version`. Then
  `page.Visuals.AddNew(modIdentifier)`, set `Data.DataTableReference`, `Data.MarkingReference` and
  `Data.WhereClauseExpression`, and map each axis with `visual.Axis("<axis name>")`, which is null when the mod has no
  axis of that name. Start from
  `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/snippets/actions/add-mod-visualization-from-analysis.ts`.
  Keep the visualization mod's id and axis names in one place in the action mod, and change them there when its
  manifest changes.
- **When the analysis doesn't have the mod,** fall back to a native visualization, and say in the script's result which
  one it drew. Searching the library instead (`add-latest-mod-visualization.ts`) needs the `LibraryRead` capability and
  the mod saved in the library: only when the user asks for it.
- **Test them together in Spotfire with the action script:** Spotfire's tools can't map a visualization's axes, and
  `connect_mod` with `AddVisualization` adds the visualization mod with its default axes. So load both mods with
  `connect_mod` (the visualization mod once, so the analysis has it), then `run_verification` the action script with an
  assertion script that reads back what it added: `visual.As(ModVisualization)`, each `Axis(name).Expression`,
  `Data.MarkingReference` and `Data.WhereClauseExpression`. That checks in the live analysis that the action mod finds
  and sets up the visualization mod; the changes are undone after. To check what the visualization mod draws, use
  `render_visualization` on one whose axes are mapped (the user maps them, or tell them which to map), compare its
  figures with `run_sql`, and read `get_mod_log`.

## Requirements and design

`BRD.md` and `TDD.md` are in the workspace folder and shared by the mods: a section for each mod, headed by its folder,
and one for what they share (a document property or a page that more than one mod uses). Number the requirements
across the workspace, so that a number means one requirement.

## Choosing the mods

A request names what the user wants, not the mods: which mods to build is your decision, recorded in `TDD.md`. Build
as few as the request needs; each kind does one thing:

| Kind (`<type>`) | Use it when the user wants |
| --- | --- |
| `ai-plugin` | Spotfire's AI chat (Ask Spotfire) to do something on request: skills with the scripts they run. The usual choice. |
| `action` | Scripts that users run from the Actions flyout, without the AI. |
| `visualization` | A chart Spotfire's own visualizations can't draw: a custom look, shape or interaction. A bar chart, table or map is a native visualization that a script adds, not a mod. |
| `skill` | A skill for the AI chat whose instructions need no scripts. |
| `agent` | An insight agent: only when the user asks for one by name. |

Several mods when the request needs several kinds, such as an answer from the AI chat drawn in a custom chart: an
`ai-plugin` whose script adds the `visualization` mod to a page and maps its axes ("Mods that work together"). Don't
split one kind across mods: one AI plugin holds all the skills and scripts of a request.

## Starting in an empty workspace

When `AGENTS.md` says there are no mods yet, still connect to Spotfire first, from the workspace folder: `npm run dev`
serves no mod yet, but Spotfire pairs with it and its tools let you look at the analysis. Then, in this order:

1. Read the instructions of each kind you may need (`node_modules/@spotfire/mods-sdk/knowledge/coding-agent/`:
   `instructions.md` for the action mod kinds, `instructions-visualization.md`) for how to turn the request into
   requirements; ask the user what only they can say, as those instructions say.
2. Write `BRD.md`, choose the mods (above), and write in `TDD.md` which mod does what and how they work together.
3. Create each mod as in "Adding a mod", then run `npm install` once and restart the development server.
4. Build and verify each mod as the instructions of its kind say, and the mods together ("Mods that work together").

## Adding a mod

1. In the workspace folder, run `npx mods-sdk new <type> --out-dir <folder> --quiet`, with `<type>` one of `action`,
   `ai-plugin`, `agent`, `skill` or `visualization`, and `<folder>` a new, short, lowercase name with hyphens, which
   also becomes the mod's id. It updates `AGENTS.md` and the workspace's `package.json` for the new mod.
2. Run `npm install` in the workspace folder. If the development server runs, restart it (`npm run dev:stop`, then
   `npm run dev`) so it builds the new mod too; pair again if `npm run dev:status` says Spotfire isn't connected.
3. Read `AGENTS.md` again, then the instructions for the new mod's kind.

## Adding a mod to a project of one mod

When the user asks for another mod in a project that has a `mod-manifest.json` at its top, that project becomes a
workspace:

1. Stop its development server if it runs (`npm run dev:stop`): its files move, and `new --quiet` refuses to move them
   while the server runs.
2. In the project folder, run `npx mods-sdk new <type> --out-dir <folder> --quiet` as above. The existing mod moves
   into a sub-folder named after its id (`--existing-dir <name>` chooses another name); `AGENTS.md` with its notes,
   `CLAUDE.md`, `.claude/`, `.mcp.json`, `BRD.md`, `TDD.md`, `node_modules/` and the other files whose names start
   with a dot stay at the top, and the top-level `package.json` becomes the workspace's.
3. Run `npm install` and start `npm run dev` in the workspace folder, read `AGENTS.md` again, and follow this file from
   then on. Put what `BRD.md` and `TDD.md` said under a heading for the existing mod. In Spotfire, the existing mod now
   has the URL of its folder: connect it with that URL before you verify it.
4. Tell the user, in your message, that the existing mod moved into its folder and why.
