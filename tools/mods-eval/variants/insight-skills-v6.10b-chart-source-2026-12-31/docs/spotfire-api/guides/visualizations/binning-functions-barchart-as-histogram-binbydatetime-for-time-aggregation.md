---
name: "visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation"
title: "Binning Functions (BarChart as histogram, BinByDateTime for time aggregation)"
version: "1.0.0"
---

## Binning Functions (BarChart as histogram, BinByDateTime for time aggregation)

A histogram in Spotfire is a `BarChart` whose categorical X axis is a binned expression and whose Y axis is `Count()` (or another aggregate). There is **no** dedicated "Histogram" visual type — always use `BarChart`.

| Function | Use case | Example |
|---|---|---|
| `AutoBinNumeric([col], n)` | Heuristic grouping into ~`n` bins | `AutoBinNumeric([Temperature], 10)` |
| `BinByEvenDistribution([col], n)` | Equal-width bins (most common histogram) | `BinByEvenDistribution([Temperature], 10)` |
| `BinByEvenIntervals([col], n)` | Equal-count (quantile) bins | `BinByEvenIntervals([Pressure], 5)` |
| `BinByDateTime([col], level, pruning_level)` | Temporal binning | `BinByDateTime([Timestamp], "Year.Month", 1)` |
| `BinBySpecificLimits([col], ...)` | Custom breakpoints | `BinBySpecificLimits([Score], 0, 50, 100)` |

**DateTime binning levels:** `"Year"`, `"Year.Quarter"`, `"Year.Month"`, `"Year.Month.Day"`, `"Year.Week.Day"`, `"Hour"`, `"Minute"`.

```typescript
import { categoricalAxis, columnRef } from "../../utils/axes";
const { BarChart } = Spotfire.Dxp.Application.Visuals;

const bar = page.Visuals.AddNew(BarChart);
bar.Title = "Orders per month";
bar.Data.DataTableReference = sourceTable;
bar.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
bar.AutoConfigure();

// Histogram: binned categorical X + Count() Y. The binned expression IS already
// categorical — feed it through categoricalAxis so the `<...>` wrapping is applied
// consistently (see action.md § "Categorical vs continuous axes").
bar.XAxis.Expression = `<BinByEvenDistribution(${columnRef(numericColumn)}, 10)>`;
bar.YAxis.Expression = "Count()";
bar.BarWidth = 1.0;  // remove gaps → true histogram appearance

// Overlapping distributions: color by a categorical column.
bar.ColorAxis.Expression = categoricalAxis(groupColumn);
```

For irregular time series, pre-aggregate in a calculated column (see [dataflow.md](../dataflow/datatable-mutations-two-paths.md)) rather than relying on `BinByDateTime` at the chart — that way the chart receives a uniform grid and aggregations like rolling averages remain well-defined.
