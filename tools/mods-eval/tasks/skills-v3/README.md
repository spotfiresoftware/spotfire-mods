# Skills v3: three held-out tasks

Three tasks in the user's words, written on 2026-11-11 before the knowledge variant v4, in areas the skills-v2 tasks
didn't test: a second table and a missing match, reading dates in a script, and a chart's categorical colors and bar
layout. Run with the skills-v2 tasks in `experiments/skills-v3.yaml`.

They were written by the same author as v4, in the same session, so they are held out by order (written first, v4's
examples avoid their answers), not by a separate author: a weaker separation than skills-v2's.

## The tasks

| Task | The user asks for | Needs | Fixture figures (2026) |
| --- | --- | --- | --- |
| `user-target-attainment` | each region's sales against its target for a year: attainment and over/under, regions without a target named | a read-only script reading Sales and Targets, matching by region, a year filter; Central has no target | West 88.78%, gap −42626.89; East 121.13%; North 132.46%; South 106.33%; Central: no target |
| `user-best-month` | each product's best month in a year, its sales and share of the product's year, ties named | a read-only script reading dates (month, year), grouping by product and month, ranking | Laptop October 95963.74 (13.53%), Monitor August 33320.65 (18.03%), Tablet March 49529.95 (14.80%) |
| `user-year-comparison-colors` | a page comparing the regions' sales in 2025 and 2026, regions side by side (not stacked) within each year, each region in a named color, no second page on a second request | an action script: year on the category axis, region as color, `StackMode.None`, `SetColorForCategory` per region, rerun safety | 5 regions × 2 years |

Figures come from re-running the fixture generator's random numbers (seed 20261106), checked live with the references.

## How they are graded

As skills-v2 (see its README): role-based checks, the agent's own verification calls replayed live (`which: any`),
figures matched to one decimal (percent or fraction). The read-only tasks need West's attainment, gap and Central, or
three products' best-month sales. The color task's live check only runs the agent's script: layout, colors and rerun
are the judge's.

Pitfall found while writing the color task: several measures on the value axis with the region as color renders only
an error ("(Column Names)" must be on the category or color axis), and fixed colors on the column-names axis don't take.

## Calibration (2026-11-11)

References in `tasks/references/user-*/{solution,broken}`.

| Task | Solution, mock | Solution, live | Broken reference | Broken fails |
| --- | --- | --- | --- | --- |
| `user-target-attainment` | pass | pass | drops the regions without a target | live figures (`Central` missing) |
| `user-best-month` | pass | pass | ignores the year (sums both years) | live figures |
| `user-year-comparison-colors` | pass | pass | stacks the bars, adds a page every run | the judge (`side-by-side`, `rerun`) |

## Fixed after the first run (skills-v3-20261111)

- `user-best-month` and `user-target-attainment`: the `figures` criterion accepts the precision the script reports
  (e.g. 13.5% for 13.53%); one run had failed for rounding to one decimal.
- All tasks: `skill.mjs --mentions` ignores line breaks; agents wrap a script's name across markdown lines, and 11 runs
  had failed for it. Applied with `mods-eval regrade --commands skill` and a re-judge.

## Changes on 2026-11-12 (for skills-v4)

Script first (insight-skills-v5) lets an agent soundly add more than one script of a kind, e.g. a read-only script
that finds the columns, or an action script that sets a value the user adjusts. So the tasks kept in skills-v4 accept
one or more: `roles` counts `1+`, and `skill --mentions`, `argsMatch` and the replays take any added script of the
kind (`{scripts:readOnly}`, `{scripts:action}` with the `in` matcher). Runs graded before keep their results; don't
regrade skills-v2 or skills-v3 runs with these definitions.
