---
name: "visualizations/cross-table-overlays--addcolumnvaluesline"
title: "Cross-table overlays — `AddColumnValuesLine`"
version: "1.0.0"
---

## Cross-table overlays — `AddColumnValuesLine`

When the overlay points (forecast curve, historical envelope, golden run, spec-band rails) live in their own `DataTable`, use `AddColumnValuesLine(dataTable, xColumn, yColumn)`. It returns a `ColumnValuesLine` whose X/Y values are read column-wise from the supporting table, preserving the layer ↔ source-data lineage that per-point reference lines cannot.

> **Set `AffectAxisRanges = true` on every cross-table overlay.** The property defaults to `false`, which means Spotfire computes the chart's autoscaled axis range from the *primary* series only (after `WhereClauseExpression` / marking limits) and then draws the overlay on top — silently clipping any overlay segment whose value falls outside that envelope. This default is harmless for in-range overlays (constant spec limits inside the data envelope, regression fits derived from the same series), but it is actively misleading for forecasts, golden runs, and spec bands sourced from a sibling table — the bigger the actual-vs-overlay gap (the very condition the chart exists to show), the more reliably the overlay is clipped off-screen. The same caveat applies to `AddHorizontalLine(otherTable, …)` and `AddVerticalLine(otherTable, …)`.

```typescript
import { availableNames, tryGetColumnByName } from "../../utils/tables";

const time = tryGetColumnByName(forecastTable, timeColumn);
const forecast = tryGetColumnByName(forecastTable, forecastColumn);
if (time == null || forecast == null) {
    return { error: `'${forecastTable.Name}' needs the columns '${timeColumn}' and '${forecastColumn}'. Its columns: ${availableNames(forecastTable.Columns)}.` };
}
const overlay = scatter.FittingModels.AddColumnValuesLine(forecastTable, time, forecast);
overlay.SortColumnReference = time;                                        // order points along X
overlay.BreakOnEmpty = true;                                               // split line at null gaps
overlay.AffectAxisRanges = true;                                           // include overlay in autoscaled axis range
overlay.Line.CustomDisplayName = "30-day forecast";
overlay.Line.Width = 2;
// Distinguish overlay from primary series: dashed / dotted / double / solid.
// Enum: Spotfire.Dxp.Application.Visuals.LineStyle = { Dash, Dot, Double, Single }.
overlay.Line.LineStyle = Spotfire.Dxp.Application.Visuals.LineStyle.Dash;
```

Style convention for overlays: `Dash` for forecasts / projections (uncertain future), `Dot` for spec limits / control bands (regulatory, not data-driven), `Double` for emphasised reference curves (golden run, target envelope), `Single` for the rare case where the overlay should read as just another data series. The same `Line.LineStyle` setter applies to every fitting model on the collection (`ReferenceLineFittingModel.Line`, `ReferenceCurveFittingModel.Line`, `StraightLineFittingModel.Line`, etc.) since they all expose styling through the shared `ReferenceCurve` node.

`AddHorizontalLine(dataTable, expression)` and `AddVerticalLine(dataTable, expression)` have analogous overloads — use them when the *position* of the line must be evaluated against a different data table (e.g., `Avg([SpecLimit])` from a limits table). The `dataTable` argument scopes the expression's column references; the line is still rendered on the host chart — and it is still **one** line. Neither overload can produce a reference per category; for that use `Layers.AddNewReferenceLayer()` with `EvaluationModes = Category` (see [Fitting Models § Reference elements: line vs layer](fitting-models-reference-lines-curves-and-cross-table-overlays.md#reference-elements-line-vs-layer)).
