---
name: "visualizations/kpi-chart--headline-tiles-with-independent-scales"
title: "KPI Chart — headline tiles with independent scales"
version: "1.0.0"
---

## KPI Chart — headline tiles with independent scales

> **Design-level pattern:** see [`brs-to-tdd/patterns/kpi-card.md`](../../../design-patterns/kpi-card.md) for when a KPI insight card is the right shape in a TDD. **When the headline metrics have mixed units (counts vs. rates vs. percentages vs. currency), use a `KpiChart` — not a `BarChart`.** A `BarChart` with `<[Axis.Default.Names]>` on X and a comma-aliased multi-measure Y expression forces every measure onto a single shared Y scale, so any one large-magnitude metric (e.g. a flow rate in the thousands alongside well counts in the single digits) crushes the other bars to near-zero slivers. `KpiChart` gives each tile its own scale by construction. When the metrics *do* share a unit and a side-by-side `BarChart` is the right shape, the value axis needs its `(Column Names)` partner axis — see [Multi-measure value axis — the (Column Names) partner axis](multi-measure-value-axis--column-names-partner-axis.md).

`KpiChart` is a *container* visual: each headline tile is a `KpiVisualization` reached via `kpi.KpiCollection.AddNew()`, and the per-tile data binding goes on that inner visualization — not on the chart itself. The `AutoConfigure()` / `Data.DataTableReference` idiom used by `BarChart`, `LineChart`, etc. **does not apply** to the outer `KpiChart`.

### Recommended: `addKpiChart` helper (`utils/visualization.ts`)

The helper folds every non-obvious construction rule into the type signature — there is no `outer-table` slot to misuse, no `AutoConfigure()` call to expect, no comma-joined multi-measure Y slot to reach for, and `ShowSparkline` defaults to `false` (matching single-row snapshot tables). Runtime guards reject `expression` strings missing the ` as [Display Name]` alias and top-level commas (the BarChart multi-measure syntax mistakenly pasted into one tile).

```typescript
import { addKpiChart } from "../../utils/visualization";
const { Color } = System.Drawing;

const kpi = addKpiChart(page, snapshotTable, [
    { title: "Open Items",  expression: `Sum([OpenCount]) as [Open Items]`,  color: Color.FromArgb(217, 83, 79) },
    { title: "Total Value", expression: `Sum([Amount]) as [Total Value]`,    color: Color.FromArgb(92, 184, 92) },
]);
```

**Markings, filterings and where clauses go on the tiles, not the chart.** A `KpiChart` has no usable `Data` node of its own — each tile owns one, and the outer `KpiChart.Data` is only a mirror of the *active* tile's. To limit a KPI panel by a marking, filter it, or scope it with a where clause, iterate `kpi.KpiCollection` and set the member on `tile.Visualization.Data`; setting it on the chart compiles, is silently discarded for every tile but the active one, and the panel keeps showing portfolio-wide totals while a sibling bar chart wired with the same marking narrows (lint `W041`):

```typescript
for (const tile of kpi.KpiCollection) {
    ensureFilteringMarking(tile.Visualization, marking);
    tile.Visualization.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowAll;
}
```

Pass `{ showSparkline: true }` per-tile when the bound table has a time dimension worth plotting beneath the headline number; pass `{ newRowPerKpi: true }` on the options object to stack tiles vertically (the helper also sets `showTitlesForKpis`, which shows each KPI's title above its row of tiles; per `api.d.ts` it has no effect while `NewRowPerKpi` is `false`, the default).

### Raw API — when full expression flexibility is needed

If the helper's constraints (one tile per metric, single aliased aggregate per tile, no comma-joined Y) don't fit a one-off case, the raw construction loop is what the helper expands to. The six non-obvious rules below are enforced by the helper's signature; if you go raw, you re-take responsibility for each.

```typescript
const { KpiChart } = Spotfire.Dxp.Application.Visuals;
const { Color } = System.Drawing;

const kpi = page.Visuals.AddNew(KpiChart);
kpi.ShowTitlesForKpis = true;  // titles above each KPI's row; only has an effect with NewRowPerKpi = true

const tiles: { title: string; expr: string; color: System.Drawing.Color }[] = [
    { title: "Open Items",  expr: `Sum([OpenCount]) as [Open Items]`,   color: Color.FromArgb(217, 83, 79) },
    { title: "Total Value", expr: `Sum([Amount]) as [Total Value]`,     color: Color.FromArgb(92, 184, 92) },
];
for (const { title, expr, color } of tiles) {
    const content = kpi.KpiCollection.AddNew();
    content.Title = title;
    const viz = content.Visualization;
    viz.Data.DataTableReference = snapshotTable;
    viz.YAxis.Expression = expr;
    viz.ShowSparkline = false;            // single-row snapshot — no series to plot
    viz.ColorAxis.DefaultColor = color;
}
```

Non-obvious points the `api.d.ts` docstrings spread across multiple classes (each enforced by the helper signature above):

- **The outer `KpiChart.Data` node is not the panel's data node.** It mirrors the *active* tile's `Data` only, so `DataTableReference`, `MarkingReference`, `Filterings`, `WhereClauseExpression` set on the chart reach at most one tile (and `LimitingMarkingsEmptyBehavior` / `…Message` reach none). Bind the table — and every marking / filtering / where clause — on every inner `content.Visualization` instead. Calling `kpi.AutoConfigure()` does not seed any tiles — the loop above is the only way to populate the chart.
- **One tile per metric is the correct shape when units differ.** Each tile gets its own Y axis scale; this is the whole reason to reach for `KpiChart` over `BarChart` for an "at-a-glance" headline that mixes counts, rates, percentages, or currency.
- **Y-axis expressions must use an alias** (`Sum([col]) as [Display Name]`) or the tile label renders as the raw expression string (e.g., `Sum([Underperformers]) as ...`). The comma-joined multi-measure alias syntax that works on a `BarChart` Y axis (`Sum([a]) as [A], Sum([b]) as [B], ...`) **does not apply here** — each tile takes a single aliased aggregate.
- **`viz.ShowSparkline = false` for single-row snapshot tables.** Otherwise Spotfire reserves vertical space for an empty sparkline area and the tile's number floats inside a half-empty box. Leave the default (`true`) only when the bound table has a time dimension worth plotting beneath the headline number.
- **`viz.ColorAxis.DefaultColor = System.Drawing.Color.FromArgb(r, g, b)`** is the way to color a tile when there is no color-by column. Useful when the card uses `InsightImage.CustomIcon(svg)` and the resulting tiles should match the icon palette — the `CustomIcon` thumbnail and the visualization the action script places must be visually coherent, or the user clicks expecting one thing and gets another.
- **`kpi.ShowTitlesForKpis = true`** displays each tile's `KpiContent.Title` above the value. Defaults to `true`. Per `api.d.ts` it shows each KPI's title when each KPI starts on a new row, and "has no effect if `NewRowPerKpi` is false" (the default).
