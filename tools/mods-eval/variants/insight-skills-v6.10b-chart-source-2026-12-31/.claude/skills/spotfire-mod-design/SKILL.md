---
name: spotfire-mod-design
description: Use first, when the user asks for something new in this Spotfire project - something they want to ask Spotfire's assistant, a page or chart to be set up, figures to be computed, or a value they want to change. Turns the request into the parts to build, and says which docs to read for it, before writing code.
---
<!-- Managed by @spotfire/mods-sdk 1.3.0: `npx mods-sdk coding-agent update` replaces this file. -->

# From the user's request to the parts, and what to read

## First: the requirements and the design

Before the parts, follow "Requirements and design" in `AGENTS.md`: check `BRD.md` against the request (write it if it
is missing), ask the open questions, and then record what you decide here in `TDD.md`: the parts, which part meets each
requirement, the data requirements (each role a script takes as a parameter), and the computations. Templates:
`node_modules/@spotfire/mods-sdk/knowledge/templates/`.

## The parts

Users describe what they want, not the parts. Read the request like this:

| The user says | Build |
| --- | --- |
| something Spotfire's assistant (the AI, Ask Spotfire) should be able to do or answer | a **skill** (`skills/<id>/SKILL.md`) that tells Spotfire's AI what to do, and the scripts it runs |
| an answer with figures: totals, rankings, comparisons, changes over time, checks against a limit | a **read-only script** that computes them and returns them; the skill quotes them and never does its own arithmetic |
| a sentence for the user: a summary, a recommendation, a decision, in a required wording or not | the **assistant**, following the skill: the script returns the figures, the skill's references hold any required wording and the rule for choosing it; never a sentence built by a script, so the user can ask for another tone or language |
| something added to or changed in the analysis: a page, charts, a table, columns, a grouping | an **action script**; the skill says what it will add, then runs it |
| one small change, e.g. a color, a title, one axis | an **action script** too, with parameters for what varies: the same result every run, unlike Spotfire's AI's own edits |
| something the skill must find or check: a table's columns, a column's values, the marked rows, a chart's settings | a **read-only script** that returns it |
| an input the user wants to adjust in the analysis and watch the result follow | a **document property** that the expressions read, and a way to edit it (skill `spotfire-document-properties`) |
| an input the user gives when asking | a **parameter** of the script, which the skill asks the user for |

Whatever the request, assume the user will ask again: a second run must not duplicate anything.

**Script first:** when a script and Spotfire's AI's built-in tools or verbs can both do a step, use the script; the
built-ins change between Spotfire versions. Leave to Spotfire's AI only what no script can do, such as rendering a
chart to check it (`design-patterns/builtin-capabilities.md`). When you change an existing skill, go through all of its
steps, also those the request doesn't mention, and move each one a built-in does to a script wherever a script can.

## What to read

Read the files for what you build, not whole folders. Paths are under `node_modules/@spotfire/mods-sdk/knowledge/`. Every pattern, and most guides here, start with
their rules; read further only for the code you need.

| You build | Read |
| --- | --- |
| any skill with scripts | `design-patterns/skill-runbook.md`; `design-patterns/builtin-or-script.md` for which part does each step; `design-patterns/roles-not-names.md` for how scripts get the user's tables and columns, and the skill's "Data it needs" section |
| figures the skill reports (a read-only script) | `design-patterns/read-only-analysis.md`, `spotfire-api/guides/dataflow/reading-data-values.md` |
| figures from dates (years, months, periods) | `spotfire-api/guides/dataflow/reading-data-values.md` (dates section) |
| data that comes in another shape on other analyses (a date or a period number, another scale, a second table) | `design-patterns/roles-not-names.md` (One role, several shapes) |
| figures from two tables (lookups, targets, joins) | `spotfire-api/guides/dataflow/reading-data-values.md` (two tables), `spotfire-api/guides/dataflow/table-relations.md` when the analysis needs a relation; columns joined onto a table: `ensureColumnsJoinedOntoTable` in `spotfire-api/guides/utils/dataflow.ts` (`DataTable.AddColumns`; there is no join transformation) |
| the same figures in a read-only and an action script | `spotfire-api/guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md` |
| a page with charts | skill `spotfire-pages-and-charts` first, then `spotfire-api/guides/action/page-management.md`, `spotfire-api/guides/action/creating-visualizations.md`, `spotfire-api/guides/action/idempotency-checklist.md` |
| a bar chart: colors per category, side by side or stacked, several measures | `spotfire-api/guides/visualizations/bar-chart-colors-and-layout.md` |
| axes and color (categorical or continuous) | `spotfire-api/guides/action/categorical-vs-continuous-axes--choose-the-right-wrapping.md`, `spotfire-api/guides/action/axis-trellis-and-color-axis-configuration.md` |
| bars or categories in a set order | `spotfire-api/guides/action/sorting-bars-by-value-categorical-x-axis.md`, `spotfire-api/guides/visualizations/categorical-sort-order--datacolumnpropertiessetcustomsortorder.md` |
| a chart over time | `spotfire-api/guides/visualizations/drillable-time-axis.md` (a time axis the user drills: year, quarter, month), `design-patterns/time-series.md`, `spotfire-api/guides/visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md` |
| linked charts, a drill-down, a table of the selected rows | `design-patterns/marking-dashboard.md`, `spotfire-api/guides/action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md`, `spotfire-api/guides/action/pattern-3--new-page-with-multiple-visualizations-page-context-markings.md` |
| a table of rows | `design-patterns/detail-table.md`, `spotfire-api/guides/action/tableplot-column-configuration.md` |
| a calculated column, bands, an expression | skill `spotfire-expressions` |
| a value the user changes | skill `spotfire-document-properties` |
| number formats on a chart | `spotfire-api/guides/visualizations/number-formatting-on-visualizations.md` |
| filtering, bookmarks | `spotfire-api/guides/action/filters-and-filtering-schemes.md`, `spotfire-api/guides/action/bookmarks.md` |
| a chart of the user's data: per item, over time, for some rows | skill `spotfire-pages-and-charts` (What a chart reads): the chart reads the user's table |
| a data table the mod builds, only for figures a chart of the user's table can't show: derived from it (filter, pivot, aggregate), or computed by a script (a fit, a ranking with ties, a forecast) | skill `spotfire-pages-and-charts` (Data tables the mod builds); derived: `design-patterns/derived-display-table.md`; computed: `writeTable` in `spotfire-api/guides/utils/tables.ts` |
| a map, heat map, scatter plot, KPI, waterfall, histogram | the pattern of that name in `design-patterns/README.md` |
| anything else | `design-patterns/README.md` and `spotfire-api/guides/README.md`: the full indexes |

Exact member names: the guide's code compiles; copy it rather than guessing. When a name is not in the docs, search
`node_modules/@spotfire/mods-api/action-mods/api.d.ts` for that one name.

Then load the skill for the topic if the table names one: `spotfire-expressions`, `spotfire-pages-and-charts`,
`spotfire-document-properties`.

Finish with the verification in `AGENTS.md`: every script you wrote has passed `run_verification` on the user's data,
and the figures were checked against a total you know.
