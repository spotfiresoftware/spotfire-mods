---
name: "visualizations/cross-table-overlays-in-a-trellis--set-a-data-relation"
title: "Cross-table overlays in a trellis — set a data relation"
version: "1.0.0"
---

## Cross-table overlays in a trellis — set a data relation

A `ColumnValuesLine` (or any `AddHorizontalLine(otherTable, …)` / `AddVerticalLine(otherTable, …)`) sourced from a *different* `DataTable` than the chart's primary table will, by default, render the same global rows in every trellis panel. To make the overlay slice per-panel, register a `DataRelation` joining the two tables on the trellis (and, where relevant, color-by / panel-axis) columns **before** the chart evaluates:

```typescript
import { columnRef } from "../../utils/axes";
// `Relations.Add(leftTable, rightTable, expression)` — the expression is a standard
// Spotfire data-relation expression: equality across one or more column pairs.
const relationExpr =
    `${mainTable.NameEscapedForExpression}.${columnRef(panelColumn)} = ${forecastTable.NameEscapedForExpression}.${columnRef(panelColumn)}`;
if (!document.Data.Relations.FindRelation(mainTable, forecastTable)) {
    document.Data.Relations.Add(mainTable, forecastTable, relationExpr);
}
```

Multi-key joins chain the comparisons with `AND` in the same string (e.g., `[A].[Product] = [B].[Product] AND [A].[Region] = [B].[Region]`). Without the relation, the overlay falls back to the unsliced set of rows — visually correct on a non-trellis chart, but misleading inside any per-panel context.

Use `Relations.FindRelation(t1, t2)` to make the registration idempotent across repeated agent runs; the `DataRelationCollection` will silently accept duplicate `Add` calls but the relation panel will accumulate redundant rows.

#### Pairing with `WhereClauseExpression` — show all overlay-relevant data

Setting `AffectAxisRanges = true` only widens the axis envelope by the overlay points that *survive* the chart's data limiting. If the chart also has a `WhereClauseExpression` narrowing the primary series to a rolling window (e.g., `[date] > DateAdd("dd", -90, Max([date]))`), the overlay's *full* extent is filtered the same way and the just-widened envelope re-collapses to the recent slice — re-clipping a divergent overlay. When the goal is to show the *gap* between actual and overlay (forecasts, golden runs, spec bands), prefer one of:

1. **Drop the where-clause.** Bind the chart to the full series and let the marking-driven filtering (Pattern 2 detail visualisations) or other axis controls scope the view.
2. **Replace the rolling-window `WhereClauseExpression` with an X-axis reference band** (see next section) so the recent window still reads visually but the autoscaled axis sees the full overlay.
