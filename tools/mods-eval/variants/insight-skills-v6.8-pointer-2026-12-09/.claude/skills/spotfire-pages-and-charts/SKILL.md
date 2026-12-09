---
name: spotfire-pages-and-charts
description: Use when a script adds or changes pages, charts, tables of rows, markings (selections) or drill-downs - e.g. an overview chart with a table of the selected rows, a dashboard page, or any page the user may ask for again. Covers rerun safety, linking by selection and the message shown when nothing is selected.
---
<!-- Managed by @spotfire/mods-sdk 1.3.0: `npx mods-sdk coding-agent update` replaces this file. -->

# Pages, charts and selections

Rules that agents broke:

- **Every chart gets a marking.** `Visuals.AddNew` leaves `Data.MarkingReference` unset; `AutoConfigure()` sets the
  analysis's default marking, but a script that sets the axes or columns itself usually doesn't call it. A chart
  without a marking can't be selected in: the user can't mark its bars or points, and nothing can be driven from it.
  (A chart the user adds in Spotfire gets the default marking.) Right after `Data.DataTableReference`, set
  `chart.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference`, unless the design gives the chart
  another marking (a drill-down detail marks in its own, below). Tables of rows too; text areas have no marking. Check
  it in the assertion script.
- **Running it again must not duplicate anything.** Users ask twice. Find the page by title
  and rebuild it, or reuse it after clearing its visuals (`addOrFindPage` and
  `clearPageVisuals` in `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/utils/page.ts`); look markings up before
  adding them (`ensureMarking`, `ensureFilteringMarking` in
  `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/utils/markings.ts`). Checklist:
  `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/action/idempotency-checklist.md`.
- **A drill-down is limited by the overview's selection and marks in its own marking.** The
  overview sets `Data.MarkingReference`; the detail adds that marking to `Data.Filterings` and
  has a different `MarkingReference`. Guide:
  `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md`.
- **Say what to do when nothing is selected.** Set
  `Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage` (the enum is
  in `Spotfire.Dxp.Data`) and `Data.LimitingMarkingsEmptyMessage` to "Select ... in <chart> to
  see ...". The default shows an empty table.
- **One change the user asked for is a small action script too.** "Make the bars blue" is an action script with the
  chart, the category and the color as parameters, so it does the same every run; Spotfire's AI's own edits vary and
  change between Spotfire versions.
- **Bar charts:** a fixed color per category is `chart.ColorAxis.Coloring.SetColorForCategory(new CategoryKey(...), Color.FromArgb(...))`;
  side by side is `chart.StackMode = StackMode.None`; several measures need `(Column Names)` on the category or color
  axis. Code: `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/visualizations/bar-chart-colors-and-layout.md`.
- **Reuse tables.** Don't add a second copy of a table or relation on rerun; look it up by name.

Page with several visualizations:
`node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/action/pattern-3--new-page-with-multiple-visualizations-page-context-markings.md`.
Choosing the chart: `node_modules/@spotfire/mods-sdk/knowledge/design-patterns/README.md` (the other patterns), and
`node_modules/@spotfire/mods-sdk/knowledge/design-patterns/marking-dashboard.md`, `detail-table.md`, `multi-page-analysis.md`.
Verify an action script with `run_verification` and an assertion script that checks what it
built, before it is rolled back.
