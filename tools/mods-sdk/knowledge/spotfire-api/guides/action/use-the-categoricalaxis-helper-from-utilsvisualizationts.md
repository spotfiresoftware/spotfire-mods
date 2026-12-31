---
name: "action/use-the-categoricalaxis-helper-from-utilsvisualizationts"
title: "Use the `categoricalAxis` helper from `utils/axes.ts`"
version: "1.0.0"
---

## Use the `categoricalAxis` helper from `utils/axes.ts`

Because TypeScript cannot catch the bare-bracket mistake, every categorical assignment in this codebase MUST go through the `categoricalAxis(...columnNames)` helper. The helper is variadic: it wraps a single column as `<[col]>` and joins N columns with `NEST` inside a single `<…>` wrapper. It exists for two reasons:

1. **Greppability.** `git grep categoricalAxis` enumerates every categorical axis assignment in the project — no need to inspect each `.Expression =` site to judge which kind of axis it is.
2. **Regression resistance.** Reviewers and future agent runs only need to enforce "categorical axis assignments use the helper" rather than re-deriving the wrapping rule each time.

```typescript
import { categoricalAxis, columnRef } from "../../utils/axes";

// Categorical slots — always via the helper.
chart.Trellis.PanelAxis.Expression = categoricalAxis(entityColumn);
bar.XAxis.Expression               = categoricalAxis("entity_id");
heatmap.XAxis.Expression           = categoricalAxis("month");
heatmap.YAxis.Expression           = categoricalAxis("entity_id");
scatter.ShapeAxis.Expression       = categoricalAxis("defect_type");
marker.MarkerByAxis.Expression     = categoricalAxis("entity_id");     // marker-layer entity grouping (required)
feature.GeometryByAxis.Expression  = categoricalAxis("region_id");   // feature-layer entity grouping (required — different property name)

// Hierarchical (multi-level) category axis — pass N columns; the helper joins
// them with NEST inside a single `<…>` wrapper.
//   categoricalAxis("a", "b")  →  `<[a] NEST [b]>`
heatmap.YAxis.Expression           = categoricalAxis("chronic_pattern", "entity_id");  // hierarchical Y
crossTable.RowAxis.Expression      = categoricalAxis("cohort", "entity_id");
trellis.PanelAxis.Expression       = categoricalAxis("region", "entity_id");

// Continuous slots — columnRef (escaped `[col]`) or an aggregation of it, never `<…>`.
line.XAxis.Expression  = columnRef(timeColumn);
line.YAxis.Expression  = `Avg(${columnRef(valueColumn)})`;
bar.YAxis.Expression   = "Sum([gap_pct_30d])";
mapLayer.XAxis.Expression = columnRef(longitudeColumn);
```

> **Never join columns inside a `<…>` wrapper with commas.** Spotfire's expression parser raises `expecting "GREATERTHAN", found ','` at runtime when it hits a comma inside the categorical-axis wrapper, e.g. `<[a], [b]>`. The correct join keyword for hierarchical category axes is `NEST`. Use `categoricalAxis(a, b)` (which joins with `NEST`) or write the literal as `<[a] NEST [b]>` — never `<[a], [b]>`.

A reviewer (human or agent) checking a generated action script should reject any direct `<[…]>` literal at a categorical assignment site — the helper exists so the wrapping is never written by hand.

```typescript
const { BarChart, LineChart } = Spotfire.Dxp.Application.Visuals;

// Bar chart with horizontal orientation
// NOTE: On BarChart, XAxis is ALWAYS the categorical axis and YAxis is ALWAYS the
// value axis, regardless of Orientation. Horizontal orientation only flips the visual
// rendering — it does NOT swap which axis takes the categorical vs. value expression.
const bar = page.Visuals.AddNew(BarChart);
bar.Title = "Amount by category";
bar.Data.DataTableReference = myTable;
bar.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
bar.Orientation = BarChartOrientation.Horizontal;
bar.XAxis.Expression = "<[entity_id]>";           // categorical (always XAxis)
bar.YAxis.Expression = "Avg([forecast_gap])";   // value (always YAxis)
bar.ColorAxis.Expression = "[status]";

// Trellis line chart
const line = page.Visuals.AddNew(LineChart);
line.Title = "Amount over time";
line.Data.DataTableReference = myTable;
line.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
line.XAxis.Expression = "[date]";
line.YAxis.Expression = "[rate]";
line.Trellis.PanelAxis.Expression = "<[entity_id]>";

// Filter data shown in any visualization
bar.Data.WhereClauseExpression = `[entity_id] IN ("E1", "E2")`;     // string list
bar.Data.WhereClauseExpression = `[status] = "active"`;           // string equality
bar.Data.WhereClauseExpression = `[flagged] = true`;    // boolean — use true/false, NOT 1/0
```

> **Boolean columns require Boolean literals.** Spotfire's expression language
> accepts `[col] = true` / `[col] = false` for Boolean columns and silently
> returns an empty result set for `[col] = 1` / `[col] = 0`. The SQL-style
> numeric coercion does not apply — there is no parse error, so the failure
> mode is "visualization shows nothing". The same rule applies to any
> expression-language string passed to Spotfire (calculated columns,
> transformation row-filters, marking `SetSelection` expressions, etc.),
> not just `WhereClauseExpression`.
