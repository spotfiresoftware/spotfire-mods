---
name: "visualizations/waterfall-chart--subtotals-and-running-total-colouring"
title: "Waterfall chart — subtotals and running-total colouring"
version: "1.0.0"
---

## Waterfall chart — subtotals and running-total colouring

> **Design-level pattern:** see [`waterfall-bridge.md`](../../../design-patterns/waterfall-bridge.md) for when to use a waterfall (the contribution sequence and subtotal flagging, the "why did X change from A to B" framing, subtotal bars and the positive/negative colour scheme).

`WaterfallChart` visualises a running total across an ordered categorical axis — floating bars for individual contributions, anchor bars for subtotals and totals. The action script must flag which category values are subtotals versus deltas; without the flag every bar floats and the reader loses their reference anchors.

```typescript
const { WaterfallChart } = Spotfire.Dxp.Application.Visuals;

const waterfall = page.Visuals.AddNew(WaterfallChart);
waterfall.Title = "Margin bridge, Q1 to Q2";
waterfall.Data.DataTableReference = varianceTable;
waterfall.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
waterfall.AutoConfigure();

// X axis: ordered contribution categories. Order matters — put the
// starting anchor first, then deltas in the intended reading sequence,
// with subtotals interspersed for legibility.
waterfall.XAxis.Expression = "<[contribution_step]>";

// Y axis: the signed delta per category. Positive climbs, negative
// descends. The base and any subtotals are anchored to the axis.
waterfall.YAxis.Expression = "Sum([delta_usd])";
```

### Subtotal and total bars

A waterfall's anchor bars are **total bars**, and they come from the X axis hierarchy, not from a list of category names: the chart has no member that marks a category value as an anchor. Put the grouping level in the X axis hierarchy, and set the level at which total bars appear:

```typescript
// Phase (e.g. "Volume", "Price", "Mix") above the individual contribution steps.
waterfall.XAxis.Expression = "<[phase] NEST [contribution_step]>";

waterfall.TotalBarVisibility = true;
// Level 0: one total bar at the end. Level 1: a subtotal bar after each phase as well.
waterfall.TotalBarLevel = 1;
waterfall.RootLevelTotalBarName = "Q2 Actual";
```

`TotalBarColor` sets the colour of the total bars. A starting value such as "Q1 Baseline" is a step like any other: it is the first bar, and the running total starts from it.

### Positive / negative / subtotal colouring

Every waterfall reader recognises the convention: rising bars = one colour (typically green), descending bars = another (typically red), anchors = neutral. Colour the bars through the chart's `ColorAxis` and its `Coloring` rules, as on any other chart's colour axis
([TablePlot per-column coloring](tableplot-per-column-coloring--categorical-and-numeric-gradient-rules.md) shows the
rule API), or leave the document's default palette. `TotalBarColor` colours the total bars.

### Cardinality bound

Waterfalls stay legible up to ~15 floating bars between anchors. Above that, either coarsen the contribution categories (roll up small deltas into an "Other" bucket) or split the bridge into multiple waterfalls trellised by phase. Do NOT let the chart accumulate 30+ floating bars — the reader loses the running-total thread.
