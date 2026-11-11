---
name: spotfire-mod-design
description: Use first, when the user asks for something new in this Spotfire project - something they want to ask Spotfire's assistant, a page or chart to be set up, figures to be computed, or a value they want to change. Turns the request into the parts to build, and says which docs to read for it, before writing code.
---

# From the user's request to the parts, and what to read

## The parts

Users describe what they want, not the parts. Read the request like this:

| The user says | Build |
| --- | --- |
| something Spotfire's assistant (the AI, Ask Spotfire) should be able to do or answer | a **skill** (`skills/<id>/SKILL.md`) that tells Spotfire's AI what to do, and the scripts it runs |
| an answer with figures: totals, rankings, comparisons, changes over time, checks against a limit | a **read-only script** that computes them and returns them; the skill quotes them and never does its own arithmetic |
| something added to the analysis: a page, charts, a table, columns, a grouping | an **action script** for anything of several steps, or that must come out the same every time; the skill says what it will add, then runs it |
| one small change, e.g. a color, a title, one axis | nothing new: the skill lets Spotfire's AI make the edit itself |
| an input the user wants to adjust in the analysis and watch the result follow | a **document property** that the expressions read, and a way to edit it (skill `spotfire-document-properties`) |
| an input the user gives when asking | a **parameter** of the script, which the skill asks the user for |

Whatever the request, assume the user will ask again: a second run must not duplicate anything.

## What to read: send a subagent

Don't read the guides yourself: whatever you read stays in your context and is sent again with every later request.
Once you know which parts to build, start **one Explore subagent** (the Task tool, `subagent_type: "Explore"`) with:

- the user's request and the parts you will build;
- the files to read, from the table below (and the topic skill's files);
- this instruction: *"Read these files. Return, verbatim and nothing else: (1) every rule in them that applies to
  this request, (2) the exact code (imports, calls, member names) for each part, copied unchanged, with the file it
  came from. Do not summarize or paraphrase rules or code."*

Work from what it returns. Read a file yourself only for something it did not return; small files (the skills, a
pattern's rules) you may read directly. Start another subagent if a later step needs other guides.


The subagent reads the files for what you build, not whole folders. Paths are under `docs/`. Every pattern, and most guides here, start with
their rules; read further only for the code you need.

| You build | Read |
| --- | --- |
| any skill with scripts | `design-patterns/skill-runbook.md`; `design-patterns/builtin-or-script.md` when unsure what needs a script |
| figures the skill reports (a read-only script) | `design-patterns/read-only-analysis.md`, `spotfire-api/guides/dataflow/reading-data-values.md` |
| figures from dates (years, months, periods) | `spotfire-api/guides/dataflow/reading-data-values.md` (dates section) |
| figures from two tables (lookups, targets, joins) | `spotfire-api/guides/dataflow/reading-data-values.md` (two tables), `spotfire-api/guides/dataflow/table-relations.md` when the analysis needs a relation |
| the same figures in a read-only and an action script | `spotfire-api/guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md` |
| a page with charts | `spotfire-api/guides/action/page-management.md`, `spotfire-api/guides/action/creating-visualizations.md`, `spotfire-api/guides/action/idempotency-checklist.md` |
| a bar chart: colors per category, side by side or stacked, several measures | `spotfire-api/guides/visualizations/bar-chart-colors-and-layout.md` |
| axes and color (categorical or continuous) | `spotfire-api/guides/action/categorical-vs-continuous-axes--choose-the-right-wrapping.md`, `spotfire-api/guides/action/axis-trellis-and-color-axis-configuration.md` |
| bars or categories in a set order | `spotfire-api/guides/action/sorting-bars-by-value-categorical-x-axis.md`, `spotfire-api/guides/visualizations/categorical-sort-order--datacolumnpropertiessetcustomsortorder.md` |
| a chart over time | `design-patterns/time-series.md`, `spotfire-api/guides/visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md` |
| linked charts, a drill-down, a table of the selected rows | `design-patterns/marking-dashboard.md`, `spotfire-api/guides/action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md`, `spotfire-api/guides/action/pattern-3--new-page-with-multiple-visualizations-page-context-markings.md` |
| a table of rows | `design-patterns/detail-table.md`, `spotfire-api/guides/action/tableplot-column-configuration.md` |
| a calculated column, bands, an expression | skill `spotfire-expressions` |
| a value the user changes | skill `spotfire-document-properties` |
| number formats on a chart | `spotfire-api/guides/visualizations/number-formatting-on-visualizations.md` |
| filtering, bookmarks | `spotfire-api/guides/action/filters-and-filtering-schemes.md`, `spotfire-api/guides/action/bookmarks.md` |
| a table added from data (pivot, aggregate) | `design-patterns/derived-display-table.md`, `spotfire-api/guides/dataflow/basic-dataflow-structure.md` |
| a map, heat map, scatter plot, KPI, waterfall, histogram | the pattern of that name in `design-patterns/README.md` |
| anything else | `design-patterns/README.md` and `spotfire-api/guides/README.md`: the full indexes |

Exact member names: the guide's code compiles; copy it rather than guessing. When a name is not in the docs, search
`node_modules/@spotfire/mods-api/action-mods/api.d.ts` for that one name.

Then load the skill for the topic if the table names one: `spotfire-expressions`, `spotfire-pages-and-charts`,
`spotfire-document-properties`.

Finish with the verification in `AGENTS.md`: every script you wrote has passed `run_verification` on the user's data,
and the figures were checked against a total you know.
