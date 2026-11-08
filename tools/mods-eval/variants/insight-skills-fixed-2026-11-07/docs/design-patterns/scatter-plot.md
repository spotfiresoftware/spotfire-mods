---
name: scatter-plot
title: Scatter Plot with Trellis
kind: visualization
version: 1.0.0
brs_triggers:
- "correlation, relationship, or pattern between two numeric variables"
- "plot X versus Y"
- "compare X and Y across [dimension]"
- "outlier detection or cluster visualization"
- "per-entity small multiples"
tdd_sections_affected:
- '1.4'
- '4'
- '5'
- '8'
implements:
- snippet: action/autoconfigure-call-ordering-after-data-table-reference.md
- snippet: action/categorical-vs-continuous-axes--choose-the-right-wrapping.md
- snippet: visualizations/trellis-panel-axis-vs-grid.md
- snippet: visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md
- snippet: action/visualization-title-and-description-llm-produced-context.md
related_patterns:
- read-only-analysis
industries: []
---
# Pattern: Scatter Plot with Trellis

See `scatter plot` for the
X / Y / Color / Size / Shape encoding taxonomy and the 2-D vs 3-D
(installed-client-only) note.

## When to use

Apply this pattern when the BRS mentions:

- Correlation, relationship, or pattern between two numeric variables
- "Plot X versus Y", "compare X and Y across [dimension]"
- Outlier detection or cluster visualization
- Per-entity small multiples ("one chart per well", "one chart per device")

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | When the BRS says "one chart per X" without bounding X's cardinality, record an **entity-cardinality assumption** (typically ≤ ~50 panels). Beyond that, trellis renders poorly and the design must either page, filter, or fall back to color-by. |
| Section 4 (Agent details) | The agent must resolve two numeric columns (X, Y), an optional grouping column (color), an optional magnitude column (size), and the trellis dimension. The insight description must name the X/Y pair and the trellis dimension. |
| Section 5 (Action script) | The action script creates a single `ScatterPlot` and configures `XAxis` / `YAxis` (continuous), `ColorAxis` / `MarkerByAxis` (categorical via `categoricalAxis`), and either `Trellis.PanelAxis` (flow) or `Trellis.RowAxis` + `ColumnAxis` (explicit grid). One reference-line or reference-layer entry per spec limit / threshold in the BRS. |
| Section 5 ("Shared Data Pipelines") | When the Y axis is a derived metric (residual, anomaly score), the underlying DataFlow is a shared cross-phase builder — see [`read-only-analysis.md`](read-only-analysis.md). |
| Section 8 (Utilities) | No new utility — uses `addOrFindPage`, `applyVizContext`, `categoricalAxis`, and the standard reference-line idioms. |

## API touch-points

- `ScatterPlot` creation, `AutoConfigure()` ordering → [snippets/action.md § AutoConfigure call ordering](../spotfire-api/guides/action/autoconfigure-call-ordering-after-data-table-reference.md)
- Axis-expression escaping rules and the `categoricalAxis()` helper for `ColorAxis` / `ShapeAxis` → [snippets/action.md § Categorical vs continuous axes](../spotfire-api/guides/action/categorical-vs-continuous-axes--choose-the-right-wrapping.md)
- Trellis: `PanelAxis` (flow) vs `RowAxis` + `ColumnAxis` (grid) → [snippets/visualizations.md § Trellis](../spotfire-api/guides/visualizations/trellis-panel-axis-vs-grid.md)
- Reference lines (horizontal/vertical) and cross-table overlays driven by a supporting DataTable → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md)
- Per-viz `Title` / `Description` via `applyVizContext` → snippets/action.md § Visualization Title and Description

## Key considerations

- **Trellis is almost always more readable than color for many series with different magnitudes.** Color is the right choice for ≤ ~8 groups with comparable Y-scales; trellis wins for high cardinality, mixed scales, or per-entity outlier inspection.
- **`PanelAxis` and `RowAxis` / `ColumnAxis` are mutually exclusive.** Pick one in Section 5 and document why — switching between them is a design change, not a runtime toggle.
- **Cardinality is a TDD-level concern.** Trellis with more than ~50 panels degrades performance. If the entity column is unbounded (e.g., wafer id, customer id), Section 1.4 must record the assumption and Section 5 should describe the fallback (filter to top-N, page, or switch to color).
- **Cross-table overlays vs constant reference lines.** Spec limits expressed as constants → `FittingModels.AddHorizontalLine` / `AddVerticalLine`. Spec limits that vary per group, change over time, or live in a separate table → `FittingModels.AddColumnValuesLine(otherTable, xCol, yCol)`. The latter is mandatory when the overlay's lineage must be traceable to a shared DataFlow, and it requires a `document.Data.Relations.Add(mainTable, overlayTable, expr)` for the overlay to slice correctly across trellis panels.
- **Marker size for large datasets.** Overplotting is the dominant failure mode on dense scatter plots — Section 5 should call out `MarkerSize = 3` (or smaller) when the BRS implies tens of thousands of rows.
