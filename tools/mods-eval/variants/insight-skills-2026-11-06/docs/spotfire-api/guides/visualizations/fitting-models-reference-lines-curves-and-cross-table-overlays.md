---
name: "visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays"
title: "Fitting Models: Reference Lines, Curves, and Cross-Table Overlays"
version: "1.0.0"
---

## Fitting Models: Reference Lines, Curves, and Cross-Table Overlays

> **Design-level pattern:** see [`brs-to-tdd/patterns/reference-overlay.md`](../../../design-patterns/reference-overlay.md) for the BRS-shape triggers that force a reference line / curve / band / box and the Section 5 decisions each one locks in (overlay shape, `AffectAxisRanges = true` rule, WhereClauseExpression interaction, sibling-overlay-table sourcing).

> **Description ↔ overlay consistency.** When the chart's `Description` (set via `applyVizContext` / `viz.Description`) names a reference curve, decline curve, trend line, forecast, spec limit, control band, regression, golden run, or envelope, the chart's `FittingModels` collection MUST back that promise. Pick the closest match:
>
> - Cross-table overlay (forecast / golden run / spec rails) sourced from a sibling `DataTable` → `AddColumnValuesLine(table, xCol, yCol)`. Register a `Relation` first when the chart is trellised; see [Cross-table overlays in a trellis](#cross-table-overlays-in-a-trellis--set-a-data-relation) below, and set `overlay.AffectAxisRanges = true` so the overlay actually renders in-range — see [Cross-table overlays — `AddColumnValuesLine`](#cross-table-overlays--addcolumnvaluesline).
> - Per-panel statistical fit (no sibling forecast available) → `AddStraightLineFit()`. Trellis-aware by construction.
> - Constant threshold (regulatory limit, target) → `AddHorizontalLine(expr)` or `AddVerticalLine(expr)` — **scalar**: one line for the whole plot; see *Reference elements: line vs layer* below when the reference varies by category. Remember the expression must be a Spotfire expression *string*, not a JS number — see the type-cast caveat below.
>
> A chart whose description names an overlay but whose code adds none reads as a half-implemented visualization at runtime. Treat the description string as a checklist item, not just a label.

### Reference elements: line vs layer

Two different APIs put a reference on a chart, and picking the wrong one produces a visual that renders but means nothing.

| Need | API | Shape |
|---|---|---|
| One value for the whole plot (a target, a portfolio threshold, `Avg(y)`) | `viz.FittingModels.AddHorizontalLine(expr)` | scalar — one line (one per trellis panel) |
| One value **per bar / per category** (each entity judged against its own threshold) | `viz.Layers.AddNewReferenceLayer()` with `EvaluationModes = ReferenceValueEvaluationModes.Category` | inherits the parent's category axis — one mark per categorical X/Y value |

A fitting-model line **cannot** be made per-category: `AddHorizontalLine` requires an expression that evaluates to a single value, and the data-table overload (`AddHorizontalLine(otherTable, expr)`) is still one line. If a chart classifies each category by comparing it against a per-category value — a ranking bar chart coloured by `suggested_action` where each entity's threshold differs — the reference **must** be a layer; a single horizontal line at a portfolio-wide total crossing forty per-entity bars is a line with no relationship to any of them, and the failure is invisible to every automated gate (the chart builds, the line renders, the numbers are real). Construction is in [Reference layers § Per-category reference](reference-layers--layersaddnewreferencelayer.md#per-category-reference--evaluationmodes--category). Lint `W037` flags a computed (non-literal) `AddHorizontalLine` / `AddVerticalLine` argument on a chart whose X or Y axis is categorical.

Per-visualization overlays (reference lines, regression fits, parametric curves, forecasts, and pre-computed multiline overlays sourced from another table) live under the `FittingModels` collection — **not** under a `ReferenceLines` property. The collection is available on `ScatterPlot`, `LineChart`, `BarChart`, `CombinationChart`, and other 2-D visuals. There is no `AddLayer(...)` method in the Action Mods API; the closest equivalent is `AddColumnValuesLine` (see below).

```typescript
// Constant horizontal line, or any expression evaluated over the chart's columns.
// Scalar: ONE line for the whole plot. For one reference per bar / category use
// Layers.AddNewReferenceLayer() — see "Reference elements: line vs layer" above.
const hLine = scatter.FittingModels.AddHorizontalLine("100");
// The argument is a Spotfire expression *string*, not a JS value. For a
// numeric threshold held in a variable, convert explicitly — passing a
// raw `number` compiles only with `as any` and is silently discarded
// at runtime (no line is drawn).
const threshold: number = 100;
scatter.FittingModels.AddHorizontalLine(String(threshold));
scatter.FittingModels.AddHorizontalLine(`${threshold}`);  // equivalent
// Label / color / line style live on the rendered curve (.Line is a ReferenceCurve),
// NOT on the fitting model itself.
hLine.Line.CustomDisplayName = "Spec limit";
hLine.Line.Color = System.Drawing.Color.FromArgb(255, 200, 0, 0);

// Vertical reference line driven by an aggregation.
scatter.FittingModels.AddVerticalLine("Avg([X])");

// Vertical line at a fixed timestamp (single event marker).
lineChart.FittingModels.AddVerticalLine(`DateTime(2024, 6, 1)`);

// Other built-ins on the same collection — same per-chart shape, different overlay type:
//   AddCurve("a + b*x")                — parametric reference curve
//   AddStraightLineFit()                — least-squares regression line
//                                         (NOT `AddStraightLine()` — that name does not exist)
//   AddForecastHoltWinters()            — Holt-Winters forecast
//   AddNew<T>(typeT)                    — for custom / less-common fitting model types

// Worked example: linear regression overlay on a trend line chart.
lineChart.FittingModels.AddStraightLineFit();
```

> **Do not cast `FittingModels` to `any`.** The entire `FittingModelCollection`
> is fully typed in `api.d.ts`. A cast like `(chart.FittingModels as any).AddX(...)`
> compiles but bypasses overload resolution, allowing real defects through —
> wrong method names (`AddStraightLine` instead of `AddStraightLineFit`),
> wrong argument types (`AddHorizontalLine(123)` instead of `AddHorizontalLine("123")`),
> and missing required parameters. The `as any` workaround documented for
> `LayoutDefinition.Add(visual)` (concrete chart `__type_` brand fields) does
> NOT apply here. If a `FittingModels` call won't compile, the call is wrong,
> not the typing.
