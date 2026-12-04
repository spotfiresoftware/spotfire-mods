---
name: "action/autoconfigure-call-ordering-after-data-table-reference"
title: "AutoConfigure call ordering after data table reference"
version: "1.0.0"
---

## AutoConfigure call ordering after data table reference

**Best practice:** call `visual.AutoConfigure()` **immediately after** assigning `Data.DataTableReference`, and **before** setting any explicit axis / color / trellis / where-clause expressions. `AutoConfigure()` overwrites axis and other settings based on the bound data, so anything you set before it will be discarded; anything you set after it is preserved.

Standard order for configuring a visualization:

1. **Construct** the visualization — `page.Visuals.AddNew(ChartType)`.
2. **Title** — `viz.Title = ...` (safe before `AutoConfigure()`; not touched by it).
3. **Description** — `viz.Description = ...; viz.ShowDescription = true` (same: not touched by `AutoConfigure()`). If the description names a reference curve, decline curve, trend, forecast, spec limit, or envelope, also configure `viz.FittingModels` to render the promised overlay — see [visualizations.md § Description ↔ overlay consistency](../visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md). If the title or description names an **order** — "ranked", "stack ranked", "sorted", "top N", "worst-first", "descending", "leaderboard" — the chart's ordering must back that promise: for a `BarChart` with a categorical X axis, set `bar.SortedBars = true` (see [§ Sorting bars by value (categorical X axis)](sorting-bars-by-value-categorical-x-axis.md)); for a `LineChart` cross-table overlay where the order matters, set `overlay.SortColumnReference`. A title that says "Top 10 wells by gap %" but renders an unsorted chart is a half-implemented card, same shape as the description-↔-`FittingModels` rule above.
4. **Data table reference** — `viz.Data.DataTableReference = table`.
5. **`AutoConfigure()`** — fills in sensible defaults for axes, legend, scales, table columns, etc., based on the bound data.
6. **Other specific configuration** — explicit `XAxis.Expression`, `YAxis.Expression`, `ColorAxis.Expression`, `Trellis.PanelAxis.Expression`, `Data.WhereClauseExpression`, `Orientation`, `AutoAddNewColumns`, etc. These override the defaults from step 5.

```typescript
const chart = page.Visuals.AddNew(ScatterPlot);  // 1. construct
chart.Title = vizTitle;                          // 2. title
chart.Description = vizDescription;              // 3. description
chart.ShowDescription = true;
chart.Data.DataTableReference = sourceTable;     // 4. data table
chart.AutoConfigure();                           // 5. auto-configure (after data, before overrides)
chart.XAxis.Expression = `[${timeColumn}]`;      // 6. explicit overrides
chart.YAxis.Expression = `[${valueColumn}]`;
chart.ColorAxis.Expression = `[${groupColumn}]`;
```

Notes:

- Putting `AutoConfigure()` **last** is wrong — it will overwrite axes and other settings you intentionally configured.
- Applies to every concrete `Visualization` subtype (`BarChart`, `LineChart`, `ScatterPlot`, `PieChart`, `CombinationChart`, `BoxPlot`, `HeatMap`, `TablePlot`, `KpiChart`, etc.). `MapChart` is the exception — it composes layers rather than configuring axes on the chart itself; **do not call `AutoConfigure()` or `AutoConfigureLayers()`** — both are ineffective on `MapChart` (neither seeds a tile / marker / feature layer, and the chart-level `Data.DataTableReference` only feeds the heuristic `AutoConfigureLayers()` uses, which silently picks the wrong table). Skip the default-chart pattern entirely and add layers explicitly via the snippet linked here (see [visualizations.md § Map Chart layers — overview](../visualizations/map-chart-layers--overview.md)). `KpiChart` is also non-standard — the outer chart has no `Data.DataTableReference` and `AutoConfigure()` does not seed tiles; populate `KpiCollection` explicitly (see [visualizations.md § KPI Chart](../visualizations/kpi-chart--headline-tiles-with-independent-scales.md)).
- `Title` / `Description` / `ShowDescription` are not affected by `AutoConfigure()`; their position relative to it is a convention, not a requirement.
