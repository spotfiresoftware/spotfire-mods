---
name: scatter-plot
title: Scatter Plot with Trellis
---
# Pattern: Scatter Plot with Trellis

See `scatter plot` for the
X / Y / Color / Size / Shape encoding taxonomy and the 2-D vs 3-D
(installed-client-only) note.

## Rules

The key considerations of this pattern; the sections below explain them.

- **Trellis is almost always more readable than color for many series with different magnitudes.** Color is the right choice for ≤ ~8 groups with comparable Y-scales; trellis wins for high cardinality, mixed scales, or per-entity outlier inspection.
- **`PanelAxis` and `RowAxis` / `ColumnAxis` are mutually exclusive.** Pick one in the TDD and document why — switching between them is a design change, not a runtime toggle.
- **Cardinality is a TDD-level concern.** Trellis with more than ~50 panels degrades performance. If the entity column is unbounded (e.g., wafer id, customer id), record the assumption under Assumptions in BRD.md, and the TDD should describe the fallback (filter to top-N, page, or switch to color).
- **Cross-table overlays vs constant reference lines.** Spec limits expressed as constants → `FittingModels.AddHorizontalLine` / `AddVerticalLine`. Spec limits that vary per group, change over time, or live in a separate table → `FittingModels.AddColumnValuesLine(otherTable, xCol, yCol)`. The latter is mandatory when the overlay's lineage must be traceable to a shared DataFlow, and it requires a `document.Data.Relations.Add(mainTable, overlayTable, expr)` for the overlay to slice correctly across trellis panels.
- **Marker size for large datasets.** Overplotting is the dominant failure mode on dense scatter plots — the TDD should call out `MarkerSize = 3` (or smaller) when the BRD implies tens of thousands of rows.

## When to use

Apply this pattern when the request mentions:

- Correlation, relationship, or pattern between two numeric variables
- "Plot X versus Y", "compare X and Y across [dimension]"
- Outlier detection or cluster visualization
- Per-entity small multiples ("one chart per well", "one chart per device")

## API touch-points

- `ScatterPlot` creation, `AutoConfigure()` ordering → [snippets/action.md § AutoConfigure call ordering](../spotfire-api/guides/action/autoconfigure-call-ordering-after-data-table-reference.md)
- Axis-expression escaping rules and the `categoricalAxis()` helper for `ColorAxis` / `ShapeAxis` → [snippets/action.md § Categorical vs continuous axes](../spotfire-api/guides/action/categorical-vs-continuous-axes--choose-the-right-wrapping.md)
- Trellis: `PanelAxis` (flow) vs `RowAxis` + `ColumnAxis` (grid) → [snippets/visualizations.md § Trellis](../spotfire-api/guides/visualizations/trellis-panel-axis-vs-grid.md)
- Reference lines (horizontal/vertical) and cross-table overlays driven by a supporting DataTable → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md)
- Per-viz `Title` / `Description` via `applyVizContext` → [utils/visualContext.ts](../spotfire-api/guides/utils/visualContext.ts)
