---
name: time-series
title: Time Series Line Chart
kind: visualization
version: 1.0.0
brs_triggers:
- trend over time, time series, temporal evolution
- show [metric] over time", "production decline", "rolling average
- forecast or projection overlay on historical data
- event bands
tdd_sections_affected:
- '1.4'
- '4'
- '5'
- '8'
implements:
- snippet: visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md
- snippet: dataflow/datatable-mutations-two-paths.md
- snippet: visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md
- snippet: visualizations/trellis-panel-axis-vs-grid.md
- snippet: dataflow/reusing-the-insight-phase-dataflow-in-the-action-script.md
related_patterns:
- read-only-analysis
industries: []
---
# Pattern: Time Series Line Chart

## When to use

Apply this pattern when the BRS mentions:

- Trend over time, time series, temporal evolution
- "Show [metric] over time", "production decline", "rolling average"
- Forecast or projection overlay on historical data
- Event bands (e.g., shutdowns, anomalies) along a date axis

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Timestamp regularity is an assumption — irregular timestamps require pre-aggregation rather than chart-side binning. Locale for date axis labels is an assumption if the BRS pins a format. |
| Section 4 (Agent details) | When the BRS asks for a rolling window or smoothing, the metric belongs in a **calculated column on a shared supporting DataTable**, not in a chart-side expression. This couples the pattern to [`read-only-analysis.md`](read-only-analysis.md): the agent's metric and the chart's series must come from the same builder. |
| Section 5 (Action script) | The action script creates a `LineChart` with a continuous X axis (time column or `BinByDateTime` for coarser granularity), an aggregated Y axis, and either `ColorAxis` (≤ ~8 series) or `Trellis.PanelAxis` (high-cardinality entities). Forecast / event overlays are added as reference layers, not per-row reference lines. |
| Section 5 ("Shared Data Pipelines") | Rolling-window calculated columns, forecast tables, and event tables are all candidates for the shared-DataFlow rule — register them in the Shared Data Pipelines table. |
| Section 8 (Utilities) | No new utility — uses `applyVizContext`, `categoricalAxis` (for trellis), and the standard reference-layer / calculated-column idioms. The forecast/event tables are themselves utilities under `src/utils/<domain>.ts` per the cross-phase pattern. |

## API touch-points

- `LineChart` axis configuration; continuous X axis with `BinByDateTime` for coarser granularity → [snippets/visualizations.md § Binning Functions](../spotfire-api/guides/visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md)
- Rolling/smoothed series via a calculated column with a `LastPeriods(...)` window → [snippets/dataflow.md § DataTable mutations: two paths](../spotfire-api/guides/dataflow/datatable-mutations-two-paths.md)
- Forecast overlay as a `ColumnValuesLine` bound to a supporting `DataTable` → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md)
- Event bands via `AddVerticalLine` (fixed timestamp) or `AddColumnValuesLine(eventsTable, …)` (multi-event) → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md)
- Trellis for many-entity charts → [snippets/visualizations.md § Trellis](../spotfire-api/guides/visualizations/trellis-panel-axis-vs-grid.md)
- Cross-phase shared DataFlow for the underlying metric series → snippets/dataflow.md § Reusing the Insight Phase DataFlow (motivated by [`read-only-analysis.md`](read-only-analysis.md))

## Key considerations

- **Irregular timestamps → pre-aggregate, don't bin on the chart.** Chart-side `BinByDateTime` on sparse data exaggerates gaps. The TDD should describe the pre-aggregation in Section 5's "Shared Data Pipelines" and bind the chart to the aggregated supporting table.
- **`Avg(...) OVER (LastPeriods(...))` works in both calc columns and chart expressions.** Prefer the **calculated column** when the same window is reused by the insight agent's metric *and* the chart — that's the cross-phase parity rule. Chart-side expressions are appropriate only when the smoothing is purely cosmetic and the insight doesn't depend on it.
- **Trellis vs color for multi-entity charts.** Color is fine for ≤ ~8 entities with comparable scales; trellis is the only readable choice for high-cardinality entities or entities with different magnitudes. Document the choice in Section 5.
- **Sparse data with gaps.** Set `lineChart.LineConnection = ConnectingPoints.OnlyAdjacent` (or equivalent) to avoid misleading interpolation across missing intervals. Otherwise users will read straight lines through gaps as "data we measured", not "data we extrapolated".
- **Locale and date format.** Date axis labels follow the document's locale. If the BRS specifies a date format, record it as a Section 1.4 assumption — the action script alone cannot enforce locale.
