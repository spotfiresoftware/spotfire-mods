---
name: "action/tableplot-vs-crosstableplot--pick-by-interaction-shape"
title: "TablePlot vs CrossTablePlot — pick by interaction shape"
version: "1.0.0"
---

## TablePlot vs CrossTablePlot — pick by interaction shape

`TablePlot` and `CrossTablePlot` both render a tabular grid, but they expose **different interaction surfaces**. Pick based on what the TDD says the user must be able to do with the table at runtime, not by which surface looks more powerful on paper. The previous § *TablePlot details tables — single-table rule* names the **escape valve** (when `TablePlot` is *not* allowed because the data spans tables); this section names the **forward decision** (when each surface is *the right pick* given the interaction shape).

| TDD intent | Pick | Why |
|---|---|---|
| "Engineer re-ranks by clicking any column header." | `TablePlot` | `TablePlot.SortInfos` is the only surface that yields native, runtime column-header sorting. `CrossTablePlot.RowAxis` is *axis order*, fixed at script time — the column header bar is decorative. |
| "Default sort by A asc, then B desc, but the user may re-rank." | `TablePlot` | Multi-key default via `SortInfos.Add(col, TablePlotColumnSortMode.Ascending\|Descending)` — insertion order is precedence order. |
| "Per-column conditional coloring (gradient on one column, categorical on another)." | `TablePlot` | `TablePlot.Colorings.AddMapping(new CategoryKey(columnName), coloring)` binds a `Coloring` to a named `DataColumn`. On `CrossTablePlot` the column identity is `Axis.Default.Names`, a synthetic key tied to the measure-axis expression — per-column targeting is awkward / fragile. |
| "Hierarchical row grouping (cohort header bands above per-entity rows)." | `CrossTablePlot` | `RowAxis.Expression = "<[cohort] NEST [entity_id]>"` is the natural shape. Approximating with `TablePlot.SortInfos` keeps the data adjacency but loses the visual band. |
| "Multi-measure pivot (one column per metric, header bar of metric names)." | `CrossTablePlot` | `ColumnAxis.Expression = "<[Axis.Default.Names]>"` produces the header bar from the measure-axis expression. `TablePlot` is a flat columnar view — no pivot. |
| "Per-cell aggregation (Sum / Avg / count, optionally per category)." | `CrossTablePlot` | `MeasureAxis.Expression` accepts arbitrary aggregation expressions (`Sum([rate])`, `Avg([gap_pct])`). `TablePlot.TableColumns.Add(col)` only takes raw `DataColumn` references — no aggregation. |
| "Axis expression references a related table (e.g. `[OtherTable].[col]`)." | `CrossTablePlot` (or another `Visualization` subtype) | See § *TablePlot details tables — single-table rule* above — the supporting table the `TablePlot` binds to must already carry every column it shows. |

**Two surfaces, two coloring shapes.** Both expose `Colorings: ColoringCollection`, but the addressing is different:

- `CrossTablePlot.Colorings.DefaultNumericReference = coloring` (or the analogous default-by-type slot) is the portable plot-wide route — same pattern as the HeatMap snippet in [visualizations.md § HeatMap — cell measure (Z) and palette](../visualizations/heatmap--cell-measure-z-and-palette.md).
- `TablePlot.Colorings.AddMapping(new CategoryKey(columnName), coloring)` is the per-column route. The `CategoryKey` part is the `DataColumn.Name` of the column the rule should colour.

**The cohort-grouping recovery on a `TablePlot`.** When you switch from `CrossTablePlot` to `TablePlot` to recover runtime sorting, the visual band that `RowAxis NEST` gave you is gone. Approximate the same read-order via two `SortInfos.Add` calls (primary on the cohort column, secondary on the impact column) and, if the cohort column is categorical, pair with `column.Properties.SetCustomSortOrder([...])` (see [visualizations.md § Categorical sort order — `DataColumn.Properties.SetCustomSortOrder`](../visualizations/categorical-sort-order--datacolumnpropertiessetcustomsortorder.md)). The rows stay adjacent; only the inter-cohort separator band is lost.
