---
name: "action/categorical-vs-continuous-axes--choose-the-right-wrapping"
title: "Categorical vs continuous axes — choose the right wrapping"
version: "1.0.0"
---

## Categorical vs continuous axes — choose the right wrapping

Spotfire distinguishes **categorical** (grouping/discrete) axes from **continuous** (value/measure) axes. Each visualization slot has a fixed expectation, and a violation throws **at runtime** — TypeScript compilation succeeds, so the agent will not catch this without inspecting axis-by-axis. Symptom in the recommendation log:

> `Error: Continuous expression not allowed.`

| Axis slot | Kind | Expression form | Example |
|---|---|---|---|
| `Trellis.PanelAxis.Expression` | Categorical | `<[col]>` | `<[entity_id]>` |
| `BarChart.XAxis.Expression` (always categorical regardless of `Orientation`) | Categorical | `<[col]>` | `<[entity_id]>` |
| `HeatMap.XAxis.Expression`, `HeatMap.YAxis.Expression` | Categorical | `<[col]>` | `<[month]>`, `<[entity_id]>` |
| `ScatterPlot.ShapeAxis.Expression` | Categorical | `<[col]>` | `<[defect_type]>` |
| `MarkerLayerVisualization.MarkerByAxis.Expression` (marker-layer entity grouping — required, see [visualizations.md § Map Chart layers — pitfalls](../visualizations/map-chart-layers--pitfalls-and-references.md)) | Categorical | `<[col]>` | `<[entity_id]>` |
| `FeatureLayerVisualization.GeometryByAxis.Expression` (feature-layer entity grouping — required; **not** `MarkerByAxis`, which does not exist on this type) | Categorical | `<[col]>` | `<[region_id]>` |
| `ColorAxis.Expression` on any visual when colouring by a discrete column | Categorical | `<[col]>` | `<[field]>` |
| `LineChart.XAxis.Expression` (time/numeric), `ScatterPlot.XAxis`/`YAxis` (numeric) | Continuous | `[col]` (bare) | `[date]` |
| `YAxis.Expression` / `MeasureAxis.Expression` (aggregations) | Continuous | aggregate expression | `Avg([rate])` |
| `MapChart` marker-layer `XAxis` / `YAxis` (lon/lat) | Continuous | `[col]` (bare) | `[longitude]` |
| `BarChart.YAxis.Expression` (always value regardless of `Orientation`) | Continuous | aggregate expression | `Sum([gap_pct])` |

Nested categorical expressions still require the outer `<…>`: `"<[country] NEST [entity_id]>"` (correct), `"[country] NEST [entity_id]"` (wrong — runtime error).

**Cross-table column references on a continuous axis require an aggregation wrapper, in addition to the bare-bracket rule.** A reference like `[OtherTable].[col]` on a marker-layer X/Y (or any continuous axis that reaches across a `DataRelation`) raises *"An aggregation method is required when the expression includes tables other than the main table"* at runtime — wrap in `Avg(…)`, `Sum(…)`, `First(…)`, etc. The same-table case is still bare. See [visualizations.md § Marker layer — point data (separate plot / positional tables)](../visualizations/marker-layer--point-data-separate-plot--positional-tables.md) for the worked example and pitfall list.
