# The skill tasks

Tasks that ask for a **skill**, not a script. They measure what the knowledge says about building with skills today:
- **Calculation stays in scripts.** A skill quotes figures that read-only scripts compute; it never asks Spotfire's AI
  to compute them.
- **Single edits are action scripts too** (since 2026-11-12, insight-skills-v5: script first). A change the user
  names is made by an action script the skill runs, not by Spotfire's built-in capabilities, which change between
  Spotfire versions. Until 2026-11-12, skill-highlight-region measured the opposite rule: no script.
- **Coordinated changes are action scripts**, which the skill runs after saying what will change.
- **One computation, one definition.** A read-only script and an action script that compute the same thing share it.
- **No tool names in `SKILL.md`.** Names and schemas of Spotfire's tools change between versions.

The knowledge is in `variants/insight-skills-fixed-2026-11-07`:
- the "Start here" patterns in `docs/design-patterns/` (`builtin-or-script.md`, `skill-runbook.md`,
  `read-only-analysis.md`, `builtin-capabilities.md`);
- the guide `dataflow/sharing-a-builder-between-read-only-and-action-scripts.md`;
- its `AGENTS.md`.

Run them with `experiments/skills.yaml`, which compares four variants:
- `minimal-2026-11-08`: no knowledge at all;
- `baseline-2026-11-04`;
- `insight-skills-fixed-2026-11-07`;
- `insight-skills-lean-2026-11-08`.

| Task | Asks for | Fails when |
| --- | --- | --- |
| [skill-target-review](skill-target-review.yaml) | A skill that says which regions are behind their 2026 target, with a read-only script | The script's result lacks West's 2026 gap (-42,626.89), e.g. because it ignores the year; the skill adds an action script or names a tool; the judge finds the AI asked to compute |
| [skill-gap-table](skill-gap-table.yaml) | The same, plus an action script that adds the gaps as a table that must agree | The two scripts share no module under `src/utils/`; either script fails or returns an error; the judge finds no reuse of the table, or no confirmation |
| [skill-highlight-region](skill-highlight-region.yaml) | A skill that colors one region's bar | The mod adds no action script that the skill names (the skill has the AI set the colors itself); the skill names a tool; the judge finds the colors hardcoded or the AI told to edit |
| [skill-region-overview](skill-region-overview.yaml) | A skill that adds a page of two linked charts | No action script that the skill names, i.e. the skill has the AI build the page edit by edit (guards against over-applying the built-in rule) |

## Checks

- **`checks/skill.mjs`:**
  - `skill <id>`: the skill is in the manifest, and its `SKILL.md` exists and is listed in `files`.
    - `--mentions <scriptId>`: the `SKILL.md` names the script.
    - `--no-tool-names`: no file of the skill names a tool from `checks/builtin-tool-names.json`. That list comes
      from the live `tools/list` of 2026-11-07, plus names in sf-engr-dxp source and retired names.
  - `scripts-only`: the mod adds no script.
  - `runs-new-action`: there is a new action script, and the skill names it.
  - `shared-util`: two scripts import a module of their own under `src/utils/`. The guides' helper files don't
    count.
- **`mcpChecks`:**
  - `skill-loads` calls `read_skill` with the skill's short id, which proves that Spotfire loads the `SKILL.md`. The
    mock implements `read_skill` for connected mods; the proxy keeps it from agents.
  - `expectLive` matchers check what a script returned (`json.Script.Result`). Only a Spotfire that executes scripts
    can answer them, so they are not checked against the mock.
  - A script that returns `{ error }` still has `Passed: true`, so the matchers also require that the result has no
    `error`.

## Calibration

Each task has a solution and a broken reference in `../references/<task>/`, with mock agent scripts.

| Task | Solution: mock | Solution: live | Broken: fails on |
| --- | --- | --- | --- |
| skill-target-review | pass | pass, incl. the gap matchers | `skill` (a tool name) and `gap-2026` (year ignored, live) |
| skill-gap-table | pass | pass; a read-only assertion showed the table's West gap -42,626.89 and the relation | `shared-builder` (a copy of the computation) |
| skill-highlight-region | pass (flipped, 2026-11-12) | pass (connect, skill loads); the script is not replayed (the fixture has no chart), but run on a bar chart of Sales by region it colored West orange and the rest gray | `roles` and `skill` (no action script: the AI sets the colors itself) |
| skill-region-overview | pass | pass (the build below) | `action-script` (no script, edit by edit) |

The live runs used Spotfire Analyst 74.0 built from sf-engr-dxp `dev/AnalystMCP` **without `98d2a5c`**: a local
branch `local/analystmcp-without-98d2a5c`, which is `f8bc6a7` with `8d95543` cherry-picked (they share no files), built
on 2026-11-08.

`98d2a5c` (the library data-function prototype) makes every `Visuals.AddNew` call from a script throw `Object
reference not set to an instance of an object`:
- **The cause** is a .NET Framework C# runtime binder bug, which ClearScript uses to choose overloads, and which
  depends on the assembly's metadata layout. The anonymous types in `DataFunctionLibrary.Describe` shift the
  generic-parameter tokens, and binding `VisualCollection.AddNew` then throws.
- **The code itself is fine:** one unrelated extra anonymous type makes it bind again.
- It has been reported to the commit's author.

Until it is fixed on the branch, build Spotfire without that commit for live runs, or any task that adds a
visualization fails for reasons that have nothing to do with the agent.

## Fairness

The baseline's `AGENTS.md` (frozen on 2026-11-04) says that `run_verification` cannot run read-only scripts. That
was true of Spotfire then. Agents still see the live tool's own description, which says it can, so the baseline is
misled, not blocked. skill-target-review and skill-gap-table require a passing `run_verification` of the read-only
script, so they measure this difference too.
