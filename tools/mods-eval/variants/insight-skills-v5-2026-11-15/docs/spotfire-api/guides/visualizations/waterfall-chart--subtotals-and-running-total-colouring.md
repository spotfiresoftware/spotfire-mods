---
name: "visualizations/waterfall-chart--subtotals-and-running-total-colouring"
title: "Waterfall chart — subtotals and running-total colouring"
version: "1.0.0"
---

## Waterfall chart — subtotals and running-total colouring

> **Design-level pattern:** see [`brs-to-tdd/patterns/waterfall-bridge.md`](../../../design-patterns/waterfall-bridge.md) for when to use a waterfall (Section 1.4 records the contribution sequence + subtotal flagging; Section 4 frames the bridge as "why did X change from A to B"; Section 5 wires subtotal bars + positive/negative colour scheme).

`WaterfallChart` visualises a running total across an ordered categorical axis — floating bars for individual contributions, anchor bars for subtotals and totals. The action script must flag which category values are subtotals versus deltas; without the flag every bar floats and the reader loses their reference anchors.

```typescript
import { WaterfallChart } from "Spotfire.Dxp.Application.Visuals";

const waterfall = document.ActivePageReference.Visuals.AddNew<WaterfallChart>();
waterfall.Data.DataTableReference = varianceTable;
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

Every waterfall reader recognises the convention: rising bars = one colour (typically green), descending bars = another (typically red), anchors = neutral. The Colors panel on the chart holds three rules that map bar type to colour; script them via the standard `Colorings` collection or leave to the document default palette.

```typescript
import { Coloring, RuleValue } from "Spotfire.Dxp.Application.Visuals.ConditionalColoring";
// Apply the same conditional-coloring pattern as any other chart's Color axis.
// The Y axis holds signed values; a `Positive` / `Negative` / `Anchor` rule set
// works exactly like the categorical-color-rule pattern documented at
// [TablePlot per-column coloring](#tableplot-per-column-coloring--categorical-and-numeric-gradient-rules).
```

### Cardinality bound

Waterfalls stay legible up to ~15 floating bars between anchors. Above that, either coarsen the contribution categories (roll up small deltas into an "Other" bucket) or split the bridge into multiple waterfalls trellised by phase. Do NOT let the chart accumulate 30+ floating bars — the reader loses the running-total thread.
