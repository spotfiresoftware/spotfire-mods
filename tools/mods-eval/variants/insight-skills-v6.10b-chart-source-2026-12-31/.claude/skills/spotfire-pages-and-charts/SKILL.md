---
name: spotfire-pages-and-charts
description: Use when a script adds or changes pages, charts, tables of rows, markings (selections) or drill-downs - e.g. an overview chart with a table of the selected rows, a dashboard page, a trend per item, or any page the user may ask for again. Covers which data a chart reads, what every chart and table needs, rerun safety, linking by selection and the message shown when nothing is selected.
---
<!-- Managed by @spotfire/mods-sdk 1.3.0: `npx mods-sdk coding-agent update` replaces this file. -->

# Pages, charts, tables and selections

These rules hold for every page, chart, table of rows and data table a script builds, whatever the chart type or
design pattern. The guides' examples follow them; where one doesn't, these win. Helpers are in
`node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/utils/` (`page.ts`, `markings.ts`, `tables.ts`,
`dataflow.ts`, `relations.ts`, `tablePlot.ts`, `axes.ts`): copy the ones you use into `src/utils/`.

## Every chart and table of rows

Right after `page.Visuals.AddNew(...)`, in this order:

1. **`Title`:** what it shows, in the user's terms. The user reads it, the script finds the chart again by it, and the
   message for an empty selection names it.
2. **`Data.DataTableReference`:** the table parameter, or a table the mod owns. Without it, `AutoConfigure()` takes
   whichever table is selected in the data panel.
3. **`Data.MarkingReference = document.Data.Markings.DefaultMarkingReference`**, unless the design gives it another
   marking (a drill-down detail, below). `AddNew` leaves it unset, and a chart without a marking can't be marked in:
   the user can't select its bars or points, and nothing can be driven from it. Tables of rows too; text areas have none.
4. **`AutoConfigure()`** if you use it, **then** the axes, the where clause (`Data.WhereClauseExpression`), filterings
   and columns. `AutoConfigure()` replaces the axes and clears the where clause, so anything set before it is lost. It
   keeps a marking already set, but sets none when a marking is already in `Data.Filterings`: then set it yourself.

Check the title, table and marking in the assertion script.

- **Axes:** a category slot takes `<[A] NEST [B]>` (`categoricalAxis`), a value slot an aggregation (`Sum([Amount])`).
  Escape every name you build into an expression (`spotfire-expressions` skill). Several measures on the value axis need
  `(Column Names)` on the category or color axis.
- **KPI chart:** `AutoConfigure()` adds one tile; set the table and marking on each tile's `Visualization.Data`
  (`utils/kpi.ts`). **Map chart:** add its layers yourself, each with its table and marking (`utils/maps.ts`).
- **Table of rows** (`TablePlot`): set the design's columns (`configureTablePlotColumns`); `AutoConfigure()` adds every
  column. More than about 10,000 rows: a where clause or a cap.

Members agents look up:

| To | Use |
| --- | --- |
| Sort bars by value | `barChart.SortedBars = true` |
| Bars side by side | `barChart.StackMode = StackMode.None` |
| A fixed color per category | `chart.ColorAxis.Coloring.SetColorForCategory(new CategoryKey("East"), Color.FromArgb(...))` (`bar-chart-colors-and-layout.md`) |
| Show only some rows | `chart.Data.WhereClauseExpression = "[Year] = 2026"` (after `AutoConfigure()`) |
| One line per category | `lineChart.LineByAxis.Expression = "<[Region]>"` |
| Sort a table of rows | `tablePlot.SortInfos.Add(column, TablePlotColumnSortMode.Descending)` |
| Cross table axes | `crossTable.RowAxis`, `ColumnAxis`, `MeasureAxis` `.Expression` |
| Show or hide the title | `visual.ShowTitle` |

## Pages

- **Found by its exact title.** The script that fills a page finds or creates it (`addOrFindPage`) and empties it
  (`clearPageVisuals`) before building, so a rerun leaves one page with one set of charts. A script that only adds to a
  page another script fills uses `findPage` and returns `{ error }` when it isn't there. The script empties the page it
  finds, so give it a title the user's own pages won't have.
- **The user sees what was built:** make the page active once, at the end.

## Selections (markings)

- **The default marking,** as Spotfire gives a chart the user adds, unless the design keeps a page's selection apart:
  then a marking of the page's own (`ensureMarking(document, "<page> selection")`). Look a marking up before adding it
  (`ensureMarking`): `Markings.Add` throws on a name in use.
- **A drill-down detail is limited by the overview's marking and marks in its own.** The detail adds the overview's
  marking to `Data.Filterings` (`ensureFilteringMarking`) and has a different `MarkingReference`: a marking in its own
  filterings can't be marked in. Guide: `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md`.
- **Say what to do when nothing is selected:** `Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage`
  (the enum is in `Spotfire.Dxp.Data`) and `Data.LimitingMarkingsEmptyMessage` = "Select ... in <overview title> to see
  ...". The default shows an empty chart.
- **Charts on two tables share a selection only through a relation** between them on the shared key (`ensureRelation`).

## What a chart reads

- **The user's table, whenever a chart of it can show the figures.** Set `Data.DataTableReference` to the table the
  script was given and let the chart do the work: the axes aggregate (`Sum(...)`, `Avg(...)`, `Count()`, a date
  bin), the where clause (`Data.WhereClauseExpression`) keeps the rows asked for, a column from another table is joined
  onto the user's table (`ensureColumnsJoinedOntoTable`) or reached through a relation (`ensureRelation`). The axes
  then read the columns the script was given, the chart follows the user's data when it changes, and marking it
  selects the user's rows.
- **A table the mod builds only for figures such a chart can't show:** a ranking with ties or a cut-off, a fit, a
  forecast, a figure combined row by row from several tables. That the read-only script computed the figures for the
  AI's answer is not a reason to write them to a table: the chart reads the same rows and shows the same figures.

## Data tables the mod builds

When a chart of the user's table can't show the figures (above):

- **One table per role, with a fixed name** (never `Tables.CreateUniqueName`), so every run and every script finds the
  same table, and a run with other arguments rebuilds it.
- **Rebuilt in place:** replace its data, never remove it and add it again. Removing a table leaves every chart on it
  with no table, even when one of the same name is added (checked in Spotfire).
- **Derived from the user's table when transformations can compute it,** keeping the source's column names, so the
  user can see how under *Data > Source Information*: a `DataFlow` on the source (`createFlowFromTable`, `addFilterRowsTransformation`,
  `addCalculatedColumnTransformation`, `addPivotTransformation`) and `addOrReplaceTable(document, name, flow)`.
  Guide: `node_modules/@spotfire/mods-sdk/knowledge/design-patterns/derived-display-table.md`.
- **Computed in the script otherwise** (a fit, a ranking with ties, a forecast): `writeTable(document, name, columns,
  rows)` in `tables.ts` writes typed columns and replaces the data on a rerun. Don't write JavaScript numbers to an STDF
  or other typed writer: a whole number reaches .NET as an integer, which a Double column rejects.
- **Columns from another table:** `DataTable.AddColumns` (`ensureColumnsJoinedOntoTable`); there is no join
  transformation for a `DataFlowBuilder`. A table keyed by the source's entity gets a relation to it.
- **Calculated columns:** `addOrUpdateCalculatedColumn`, which adds, updates the expression on a rerun, and returns
  `{ error }` with Spotfire's reason for an invalid expression.

## Running it again

Users ask twice, and with other arguments. A rerun finds by name or title everything it added (page, chart, marking,
table, column, relation) and brings it to what the current arguments describe: no second copy, and no copy of the
first run's choices. Checklist:
`node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/action/idempotency-checklist.md`.

## One change the user asked for is a small action script too

"Make the bars blue" is an action script with the chart, the category and the color as parameters, so it does the
same every run; Spotfire's AI's own edits vary and change between Spotfire versions.

Page with several charts:
`node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/action/pattern-3--new-page-with-multiple-visualizations-page-context-markings.md`.
Choosing the chart: `node_modules/@spotfire/mods-sdk/knowledge/design-patterns/README.md`, and
`marking-dashboard.md`, `detail-table.md`, `multi-page-analysis.md` there.
