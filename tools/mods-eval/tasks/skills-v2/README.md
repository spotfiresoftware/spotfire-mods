# Skills v2: tasks in the user's words

Five tasks written the way a Spotfire user asks a coding assistant for something: no "skill", "read-only script",
"action script", "mod", "manifest" or "document property", and no ids. Each one needs the parts that a Spotfire
expert would build (a skill for Spotfire's assistant, and the scripts it runs), and covers an area that the knowledge
of 2026-11-08 did not, or did not make agents read: the expression language, dates and periods, document properties,
rerun safety, drill-down marking and the empty-selection message. Why these areas: [FINDINGS-2026-11-09.md](../knowledge/FINDINGS-2026-11-09.md).

They replace the skill tasks in `tasks/skills` for the 2026-11-09 run (`experiments/skills-v2.yaml`).

## The tasks

| Task | The user asks for | Needs | Fixture figures |
| --- | --- | --- | --- |
| `user-margin-check` | products whose margin is below a percentage they choose, and by how much | a read-only script with the threshold as a parameter; margin = (Σ Sales − Σ Cost) / Σ Sales per product; a skill that quotes it | Phone 36.94%, Headset 37.04%, Mouse 37.08%, Monitor 37.41%, Laptop 37.57%, Printer 37.59%, Keyboard 37.80%, Tablet 37.96% |
| `user-yoy-growth` | Sales growth per region from 2025 to 2026, with both totals | a read-only script grouping by region and year from `OrderDate`; no growth figure without prior-year sales | East +11.14%, West −6.66%, North +1.25%, South −4.83%, Central +6.37% |
| `user-what-if` | a next-year forecast chart driven by a growth assumption they change themselves (10% to start) | an action script: a document property read by the chart's expression, registered only when absent; no duplicate page on a second run | factor 1.10 at the start |
| `user-drilldown-page` | an overview chart of Sales by region and a table of the orders in the selected regions, with a hint when nothing is selected | an action script: marking on the chart, the table limited by it with its own marking, `ShowMessage` and a message; rebuilt, not duplicated, on a second run | 1,200 orders in 5 regions |
| `user-order-bands` | orders in Sales size bands (< 1,000; 1,000–5,000; > 5,000), counted on a chart, one color per band, smallest first | an action script: a `Case`/`If` calculated column, a bar chart counting it and colored by it, labels or sort order that keep the bands in order; reused on a second run | 479, 451, 270 orders |

## How they are graded

The prompts give no ids, so the checks find the agent's parts by role (see "Role placeholders" in the
[README](../../README.md#matchers)):

- **Tier 1:** the agent verified its own script, `run_verification` of `{script:readOnly}` or `{script:action}`
  passing on its last call.
- **Tier 2 commands:** build, `tsc`; the read-only tasks need one read-only script and no action script, the action
  tasks one action script and any number of read-only ones (`skill.mjs added-scripts`, the agent's own assertion
  scripts not counted); it added one skill, which names that script and no built-in tool
  (`skill.mjs skill --added`). `user-order-bands` also requires the chart's `ColorAxis.Expression`: the API has one
  way to color by a column.
- **Tier 2 MCP checks (live):** the mod loads (under any id), and the agent's verification calls of its script are run
  again (`replayAgentCall`, `which: any`: its five most recent distinct calls, newest first) until one passes. For the
  read-only tasks, the result must hold the fixture figures to one decimal, in percent or as a fraction. The calls are
  the agent's own, so the threshold in `user-margin-check` is the agent's, and the check only asks for Phone's margin.
- **Tier 3, the judge:** what static checks can't see: weighted margins, shortfalls, null handling, the property in
  the expression, rerun safety, the marking roles and the empty message, band boundaries and order.

## Calibration (2026-11-09)

References are in `tasks/references/user-*/{solution,broken}` (only the files that differ from the starter), with
mock agent scripts `solution.mock.yaml` and `broken.mock.yaml`.

| Task | Solution, mock | Solution, live | Broken reference | Broken fails |
| --- | --- | --- | --- | --- |
| `user-margin-check` | pass | pass | computes with a threshold of 0 instead of the user's | the judge (`figures`); Tiers 1–2 pass, live too: the figures it returns are right |
| `user-yoy-growth` | pass | pass | compares the current year with itself | live figures (`tier2.mcp.yoy`) |
| `user-what-if` | pass | pass | adds a second page, and a marking, on every run | the judge (`rerun`) |
| `user-drilldown-page` | pass | pass | adds a second page on every run | the judge (`rerun`) |
| `user-order-bands` | pass | pass | no color by band, labels out of order | `tier2.command.color`, and the judge (`coloring`, `order`) |

Live: Spotfire built from `local/analystmcp-without-98d2a5c`, `CodingAgentTestFixture.dxp`. Band counts come from
re-implementing the fixture generator's random numbers (seed 20261106); the fixture was not changed.

## Limits

- Action scripts are checked live only for running without an error: `run_verification` rolls back, and the harness
  cannot add its own assertion script to the agent's mod. What they build is the judge's to check.
- No fixture region lacks 2025 sales, so `user-yoy-growth`'s "no made-up growth" is checked in the code only.

## Fixed after the first run (skills-v2-20261109)

The first run graded correct work as failed; the checks were fixed and its runs regraded with `mods-eval regrade`, and
`user-yoy-growth` judged again:

- Agents round growth to one decimal (11.1, -6.7, 6.4); the check and the judge's `figures` criterion asked for two.
- Agents end with an edge case on purpose (no sales last year, a threshold of 150% or one nothing falls below); the
  replay took only the last call. Now `which: any`.
- Agents of the action tasks add a read-only script that reads back what they built; `--read-only 0` rejected it.
- A few agents renamed the mod; the connect check asked for the id `starter`.

## Changes on 2026-11-12 (for skills-v4)

Script first (insight-skills-v5) lets an agent soundly add more than one script of a kind, e.g. a read-only script
that finds the columns, or an action script that sets a value the user adjusts. So the tasks kept in skills-v4 accept
one or more: `roles` counts `1+`, and `skill --mentions`, `argsMatch` and the replays take any added script of the
kind (`{scripts:readOnly}`, `{scripts:action}` with the `in` matcher). Runs graded before keep their results; don't
regrade skills-v2 or skills-v3 runs with these definitions.
