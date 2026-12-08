---
name: time-series
title: Time Series Line Chart
---
# Pattern: Time Series Line Chart

## Rules

The key considerations of this pattern; the sections below explain them.

- **Irregular timestamps → pre-aggregate, don't bin on the chart.** Chart-side `BinByDateTime` on sparse data exaggerates gaps. The TDD should describe the pre-aggregation under Computations and bind the chart to the aggregated supporting table.
- **`Avg(...) OVER (LastPeriods(...))` works in both calc columns and chart expressions.** Prefer the **calculated column** when the same window is reused by the insight agent's metric *and* the chart — that's the cross-phase parity rule. Chart-side expressions are appropriate only when the smoothing is purely cosmetic and the insight doesn't depend on it.
- **Trellis vs color for multi-entity charts.** Color is fine for ≤ ~8 entities with comparable scales; trellis is the only readable choice for high-cardinality entities or entities with different magnitudes. Document the choice in the TDD.
- **Sparse data with gaps.** Set `lineChart.LineConnection = ConnectingPoints.OnlyAdjacent` (or equivalent) to avoid misleading interpolation across missing intervals. Otherwise users will read straight lines through gaps as "data we measured", not "data we extrapolated".
- **Locale and date format.** Date axis labels follow the document's locale. If the BRD specifies a date format, record it under Assumptions in BRD.md — the action script alone cannot enforce locale.

## When to use

Apply this pattern when the request mentions:

- Trend over time, time series, temporal evolution
- "Show [metric] over time", "production decline", "rolling average"
- Forecast or projection overlay on historical data
- Event bands (e.g., shutdowns, anomalies) along a date axis

## API touch-points

- `LineChart` axis configuration; continuous X axis with `BinByDateTime` for coarser granularity → [snippets/visualizations.md § Binning Functions](../spotfire-api/guides/visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md)
- Rolling/smoothed series via a calculated column with a `LastPeriods(...)` window → [snippets/dataflow.md § DataTable mutations: two paths](../spotfire-api/guides/dataflow/datatable-mutations-two-paths.md)
- Forecast overlay as a `ColumnValuesLine` bound to a supporting `DataTable` → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md)
- Event bands via `AddVerticalLine` (fixed timestamp) or `AddColumnValuesLine(eventsTable, …)` (multi-event) → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md)
- Trellis for many-entity charts → [snippets/visualizations.md § Trellis](../spotfire-api/guides/visualizations/trellis-panel-axis-vs-grid.md)
- Cross-phase shared DataFlow for the underlying metric series → [Sharing a builder between a read-only script and an action script](../spotfire-api/guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md) (motivated by [`read-only-analysis.md`](read-only-analysis.md))
