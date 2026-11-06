---
name: "visualizations/multi-measure-value-axis--column-names-partner-axis"
title: "Multi-measure value axis — the (Column Names) partner axis"
version: "1.0.0"
---

## Multi-measure value axis — the (Column Names) partner axis

A `BarChart` (or `LineChart`) that compares several computed measures side by side — the tornado / sensitivity shape, N aliased expressions on one value axis — needs somewhere to put the measure *identity*. When the value axis carries more than one measure, the aliases become values of the virtual `Axis.Default.Names` column, and **that column must appear on the category, colour or trellis axis**. Otherwise the chart is created without error and fails at render:

> With multiple columns on the value axis, "(Column Names)" has to be selected on the category axis or used to color by or trellis by.

Construction-succeeds / render-fails is the worst failure mode for a generated action script: no exception reaches the `catch`, no notification fires, and action-script `console.log` reaches no log — the author's only signal is the banner on the chart.

```typescript
import { categoricalAxis, AXIS_COLUMN_NAMES } from "../../utils/visualization";
const { BarChart, BarChartOrientation } = Spotfire.Dxp.Application.Visuals;

const tornado = page.Visuals.AddNew(BarChart);
tornado.Data.DataTableReference = supporting;
tornado.Orientation = BarChartOrientation.Horizontal;

// N aliased measures on the value axis …
tornado.YAxis.Expression = drivers
    .map((d) => `${d.expression} as [${d.label}]`)     // labels from the text bundle
    .join(", ");

// … so the category axis MUST be the column names. Any other category axis
// (a domain column, a classification) is rejected at render.
tornado.XAxis.Expression = categoricalAxis(AXIS_COLUMN_NAMES);

// Optional: colour by measure too. Legal — Axis.Default.Names may sit on any
// of category / colour / trellis; it only needs to be on at least one.
tornado.ColorAxis.Expression = categoricalAxis(AXIS_COLUMN_NAMES);
```

**One measure or many? — the fork, in one place.**

| Shape | Value axis | Partner axis | Notes |
|---|---|---|---|
| One measure per bar, bars are categories | `Sum([metric])` | any categorical column via `categoricalAxis(col)` | The common case. |
| Several measures compared side by side (tornado, driver comparison) | `expr1 as [A], expr2 as [B], …` (top-level commas) | **`categoricalAxis(AXIS_COLUMN_NAMES)`** on X, Color, or Trellis.PanelAxis | Mixed units share one scale — if the metrics have different units, use `addKpiChart` instead (see [KPI Chart — headline tiles with independent scales](kpi-chart--headline-tiles-with-independent-scales.md)). |
| KPI tile | one aliased aggregate per tile | n/a | The comma-joined multi-measure syntax is **illegal** on a `KpiChart` tile — `addKpiChart` rejects a top-level comma. |

Commas *inside* a function call (`Sum(If([c] = "A", [v], 0)) as [T]`) or a bracketed column name (`[Revenue, net]`) are not the multi-measure syntax — only a comma at bracket depth zero is. Lint rule `W033` flags a multi-measure `YAxis.Expression` whose receiver has no `Axis.Default.Names` / `AXIS_COLUMN_NAMES` on any partner axis, using the same depth-aware comma test as `addKpiChart`'s guard.