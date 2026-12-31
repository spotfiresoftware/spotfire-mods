---
name: kpi-card
title: KPI Summary
---

# Pattern: KPI Summary

## Rules

The key considerations of this pattern; the sections below explain them.

- **Compute the numbers in a read-only script.** Counts, totals and thresholds are values a read-only script returned;
  the skill quotes them in its reply. The model never computes them itself.
- **Column names flow through as parameters.** When the metric depends on columns of the user's data, the scripts take
  them as parameters — see [roles, not names](roles-not-names.md).
- **Say nothing about a condition that didn't occur.** When a count is zero, the skill leaves it out of its reply
  instead of reporting "0 items in state Z", unless the user asked about Z.
- **One finding per severity level.** When thresholds sort the items into levels (critical, warning, info), report each
  level that occurs, most severe first, rather than one summary with nested conditions.
- **Offer the next step.** After the numbers, the skill offers what the user can do: show the items (mark them, or a
  page with a table of them), or change the threshold.
- **A chart of the headline numbers is built from the source table.** When the action script shows the numbers in a
  chart (a bar of the counts, a donut of the bucket shares, KPI tiles), it derives the chart's table from the same
  per-row table the read-only script reduced, with a `DataFlowBuilder` rooted on it and a fixed table name
  (`addOrReplaceTable`), so the user can see how the numbers came about. See
  [`derived-display-table.md`](derived-display-table.md). Only numbers no transformation can compute are written with
  `writeTable`.
- **When the headline metrics have mixed units (counts vs. rates vs. percentages vs. currency), use a `KpiChart`, not a
  `BarChart`.** A `BarChart` with `<[Axis.Default.Names]>` on X and a comma-aliased multi-measure Y expression puts
  every measure on one Y scale, so one large metric (an amount in the thousands next to counts in the single digits)
  crushes the other bars to slivers. `KpiChart` gives each tile its own scale — see
  [KPI Chart](../spotfire-api/guides/visualizations/kpi-chart--headline-tiles-with-independent-scales.md).
- **KPI tile headline values follow the bound column's `Formatter`, not `KpiYAxis.Formatting`.** See
  [`visualization-number-formatting.md`](visualization-number-formatting.md). Changing
  `KpiYAxis.Formatting…DecimalDigits` on the inner `KpiVisualization` has no effect on the headline number; it
  controls only the sparkline scale.
- **When a tile's expression uses a value the user may change** (a price, an exchange rate, a target), keep it in an
  editable document property and read it both in the tile expression and in the read-only script. See
  [`editable-document-property.md`](editable-document-property.md).

## When to use

Apply this pattern when the request mentions:

- Summary number, headline metric, KPI, "at-a-glance" value
- "Show the user that X of Y items are in state Z"
- Multiple thresholds with severity-coded outcomes (e.g., green / yellow / red)

## API touch-points

- Showing the items: mark them in the default marking with `marking.SetSelection(rowSelection, dataTable)` →
  [Coordinating markings across visualizations](../spotfire-api/guides/action/coordinating-markings-across-visualizations.md)
- Mixed-unit headline KPI tiles — the `addKpiChart(page, table, tiles[, options])` helper, not a `BarChart` with a
  comma-aliased multi-measure Y →
  [KPI Chart](../spotfire-api/guides/visualizations/kpi-chart--headline-tiles-with-independent-scales.md)
