---
name: "visualizations/reference-layers--layersaddnewreferencelayer"
title: "Reference layers — `Layers.AddNewReferenceLayer()`"
version: "1.0.0"
---

## Reference layers — `Layers.AddNewReferenceLayer()`

> **Design-level pattern:** see [`reference-overlay.md`](../../../design-patterns/reference-overlay.md) — band vs box vs line vs filter is a design call about what the user is being asked to interpret (comparison vs containment vs scoping).

When a chart needs to highlight a rolling window (recent N days, in-spec band, change-of-process boundary) *without* filtering its data, add a `ReferenceLayer` via `chart.Layers.AddNewReferenceLayer()` and configure it as a vertical band on the X axis. The two endpoints of the band are supplied as expressions on `ValueColumn` and `SecondaryValueColumn`, and `ValueAxis = ReferenceElements.ValueAxis.X` flips the band from its default Y-axis orientation:

> A `ReferenceLayer` is a container of optional sub-renderers — `Band`, `Line`, `Box`, `Marker`, `Label`. **Every sub-renderer is disabled by default**; opt in via `.Enabled = true` (or, for the band specifically, `Band.FillEnabled = true`). Adding the layer alone renders nothing.

```typescript
import { columnRef } from "../../utils/axes";
const { ReferenceElements } = Spotfire.Dxp.Application.Visuals;

const refLayer = lineChart.Layers.AddNewReferenceLayer();
refLayer.ValueAxis = ReferenceElements.ValueAxis.X;                       // vertical band, not horizontal
refLayer.ValueColumn.Expression =
    `DateAdd("dd", -90, Max(${columnRef(timeColumn)})) as [From]`;                  // band start
refLayer.SecondaryValueColumn.Expression =
    `Max(${columnRef(timeColumn)}) as [To]`;                                        // band end
refLayer.Band.FillEnabled = true;
refLayer.IsBackground = true;                                              // render behind the data layer
refLayer.Transparency = 0.85;                                              // subtle backdrop, not a foreground patch
```

Both expressions must resolve to the X-axis data type (date / numeric / category) — they live on the same column as the chart's `XAxis.Expression`. Without `ValueAxis.X` the band renders as a horizontal stripe across the Y axis (the default), which is the wrong shape for a date window. Wrap the setup in `try/catch` if the chart is built lazily — `Layers` is available on every 2-D viz, but referencing a column that doesn't exist on the bound table at evaluation time will throw mid-script.

```typescript
// Horizontal reference line at a fixed Y value — e.g., spec limit, threshold, target.
const { LineStyle } = Spotfire.Dxp.Application.Visuals;

const refLine = chart.Layers.AddNewReferenceLayer();
refLine.ValueAxis = ReferenceElements.ValueAxis.Y;     // Y for horizontal, X for vertical
refLine.Expression = `${threshold}`;                   // constant or aggregate expression
refLine.Line.Enabled = true;                           // REQUIRED — line is off by default
refLine.Line.Stroke = refLine.Line.Stroke.WithStyle(LineStyle.Dash);
refLine.IsBackground = true;
```

### Per-category reference — `EvaluationModes = Category`

This is the case `FittingModels.AddHorizontalLine` cannot serve (see [Fitting Models § Reference elements: line vs layer](fitting-models-reference-lines-curves-and-cross-table-overlays.md#reference-elements-line-vs-layer)). A reference layer inherits the parent visualization's category, colour and trellis axes, and `ReferenceValueEvaluationModes` selects which of them it groups by — `Category` evaluates the expression **once per categorical X/Y value**, which is exactly "each bar gets its own reference":

```typescript
import { columnRef } from "../../utils/axes";
const { ReferenceValueEvaluationModes } = Spotfire.Dxp.Application.Visuals.ReferenceElements;

// A reference layer rather than a fitting model: with `Category` evaluation it
// takes the parent's category axis, so the reference is each entity's own
// threshold rather than one number for the whole population.
const reference = ranking.Layers.AddNewReferenceLayer();
reference.Expression = `Avg(${columnRef(thresholdColumn)})`;        // per-entity column on the bound table
reference.EvaluationModes = perEntity
    ? ReferenceValueEvaluationModes.Category
    : ReferenceValueEvaluationModes.None;                  // None = one value over all data (the scalar case)
reference.Name = "Reference";              // user-visible
reference.Line.Enabled = true;                             // the element is off until a shape is enabled
reference.LegendItem.Visible = true;                       // otherwise the mark is unexplained
```

`ReferenceValueEvaluationModes`: `Category` (per categorical X/Y value) · `Color` (per colour) · `Trellis` (per panel) · `All` (every combination) · `None` (over all data — the scalar case, and the correct choice when one threshold genuinely applies to every category). `Name`, `Line.Enabled` and `LegendItem.Visible` are the three assignments worth making every time; `Line`, `Band`, `Box`, `Marker`, `Label` and `LineConnection` each carry their own `Enabled` flag.

> **The tempting workaround is a trap.** Plotting the per-entity reference as a second aliased measure on the value axis (`Sum([value]) as [Value], Avg([threshold]) as [Threshold]`) does render — but a multi-measure value axis requires `Axis.Default.Names` on the category, colour or trellis axis (see [Multi-measure value axis](multi-measure-value-axis--column-names-partner-axis.md)), and with the entity already on the category axis only colour is free, so the chart loses its classification colouring. The reference layer keeps `ColorAxis` for the classification.

> **`ReferenceElements.Line` ≠ `FittingModels.Line`.** They share a name but expose different APIs. `FittingModels.Line` (returned by `AddStraightLineFit`, `AddColumnValuesLine`, etc.) has a mutable `LineStyle` property — `fit.Line.LineStyle = LineStyle.Dash` is correct. `ReferenceElements.Line` (on a `ReferenceLayer`) does not — its `Stroke` is an immutable `Styles.Stroke` and the line style is changed via the builder: `ref.Line.Stroke = ref.Line.Stroke.WithStyle(LineStyle.Dash)`. Importing `LineStyle` is the same in both cases (`Spotfire.Dxp.Application.Visuals.LineStyle`), only the assignment site differs.
