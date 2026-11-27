---
name: "visualizations/pre-rendered-overlay-tables-for-linescatter-charts"
title: "Pre-rendered overlay tables for line/scatter charts"
version: "1.0.0"
---

## Pre-rendered overlay tables for line/scatter charts

When a chart needs an overlay computed by the agent (forecast curve, spec band envelope, anomaly windows), materialize it as a supporting `DataTable` produced by the same shared builder used by the insight phase, then attach it via `AddColumnValuesLine` (or `AddHorizontalLine(otherTable, …)` / `AddVerticalLine(otherTable, …)`) per the [Fitting Models](#fitting-models-reference-lines-curves-and-cross-table-overlays) section above. Register the data relation **before** the chart evaluates so the overlay slices per trellis panel. The cross-phase pipeline is covered by the design pattern in [`read-only-analysis.md`](../../../design-patterns/read-only-analysis.md) and the corresponding snippet in dataflow.md.
