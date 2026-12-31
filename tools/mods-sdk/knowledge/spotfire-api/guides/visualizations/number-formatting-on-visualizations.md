---
name: "visualizations/number-formatting-on-visualizations"
title: "Number formatting on visualizations"
version: "1.0.0"
---

## Number formatting on visualizations

> **Design-level pattern:** see [`visualization-number-formatting.md`](../../../design-patterns/visualization-number-formatting.md) for when each formatting strategy is appropriate.

Spotfire's default numeric output is two trailing decimals with no thousands separator (e.g. `12.00`, `1234.50`, `0.15`) and is almost never what an insight-agent visualization should show. Formatting lives in two places — the bound `DataColumn`'s `Properties.Formatter` (column-level) or the visualization's per-axis `Scale.Formatting` (axis-level) — and the right place depends on **who owns the table** and whether the axis value comes from a single source column.

### Where to call which helper

| Bound table / axis expression | Formatting call | Where in code |
|---|---|---|
| Single agent-owned column (e.g. `[agent_col]` or `Sum([agent_col])`, where the agent built the table) | `setColumnNumberFormat(table, columnName, opts)` | At the table-production helper (`addOrReplaceTable`, `Tables.Add(name, dataFlow)`, the wrapper around `addPersistentDataFunction`). Applied **once on creation**; every chart that later binds to the column inherits the format. |
| Single user-supplied column (table pre-dates the agent — typically a script parameter) | `applyNumberFormat(viz.YAxis.Scale.Formatting, …)` (or `applyPercentageFormat` / `applyIntegerFormat`) | On the chart that needs it, **after** the axis expression is set. The agent must not mutate the user's column formatters. |
| Mixed expression — spans tables via a relation, computes a derived value, or `<[Axis.Default.Names]>` multi-measure | Axis-level via `applyNumberFormat(viz.YAxis.Scale.Formatting, …)`. Column-level is **not** an option — there is no single source column for the axis value to inherit from. | Same as the user-table case. |

The three helpers `applyIntegerFormat`, `applyNumberFormat`, and `applyPercentageFormat` all take a `Spotfire.Dxp.Application.Visuals.Formatting` instance — pass `viz.YAxis.Scale.Formatting`, `viz.XAxis.Scale.Formatting`, or `viz.ColorAxis.Scale.Formatting` for `BarChart` / `LineChart` / `ScatterPlot` / `CombinationChart` etc. (any chart whose axis is a `ScaleAxis`).

### KPI tiles always require the column-level path

`KpiYAxis` (the `viz.YAxis` of the inner `KpiVisualization` reached via `kpi.KpiCollection.AddNew()`) extends `SparklineYAxisBase`, and its `Formatting` controls only the **sparkline scale** — which is hidden by default in single-row snapshot tables (`viz.ShowSparkline = false`, the helper default). The big tile number is sourced from the bound `DataTable` column's `Properties.Formatter`. Therefore: KPI tiles require `setColumnNumberFormat` on the bound column, full stop. This holds even when the snapshot table is *derived from* a user table (e.g. via a `DataFlowBuilder` rooted on the user table) — the snapshot itself is agent-owned, so column-level formatting is correct on the snapshot's columns.

Mutating `KpiYAxis.Formatting…IntegerFormatter.DecimalDigits = 0` or any sibling slot has **no effect** on the headline value. This is the most common cause of "I set `DecimalDigits = 0` but the tile still shows `12.00`".

### Worked example — all three cases in one script

```typescript
import { addKpiChart } from "../../utils/kpi";
import { applyNumberFormat, applyPercentageFormat, setColumnNumberFormat } from "../../utils/formatting";
const { BarChart, LineChart } = Spotfire.Dxp.Application.Visuals;

// 1. Agent-owned snapshot table — format columns at the production site.
//    Every chart that binds to these columns (KpiChart, BarChart, ...) inherits.
const snapshot = addOrReplaceTable(document, SNAPSHOT_TABLE_NAME, buildSnapshotFlow(/* ... */).Build());
setColumnNumberFormat(snapshot, "open_count",   { decimalDigits: 0, useGrouping: true });
setColumnNumberFormat(snapshot, "total_value",  { decimalDigits: 0, useGrouping: true });
setColumnNumberFormat(snapshot, "gap_pct",      { percentage: true, decimalDigits: 0 });

// KPI tile — headline value follows the COLUMN formatter set above.
// Mutating kpi.KpiCollection[i].Visualization.YAxis.Formatting would no-op.
const kpi = addKpiChart(page, snapshot, [
    { title: "Open Items",  expression: `Sum([open_count])  as [Open Items]` },
    { title: "Total Value", expression: `Sum([total_value]) as [Total Value]` },
    { title: "Gap %",       expression: `Avg([gap_pct])     as [Gap %]` },
]);

// 2. Chart bound to a USER-supplied table — axis-level only.
//    The script must not touch column formatters on a table it doesn't own.
const salesTable: Spotfire.Dxp.Data.DataTable = /* script parameter */;
const line = page.Visuals.AddNew(LineChart);
line.Title = "Rate over time";
line.Data.DataTableReference = salesTable;
line.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
line.AutoConfigure();
line.XAxis.Expression = `[date]`;
line.YAxis.Expression = `Sum([rate])`;
applyNumberFormat(line.YAxis.Scale.Formatting, 0);  // 123456 → 123,456

// 3. Mixed expression spanning two tables — axis-level is the only option.
//    No single source column owns this axis value; column-level can't apply.
//    (Assumes a DataRelation between snapshot and salesTable is registered.)
const bar = page.Visuals.AddNew(BarChart);
bar.Title = "Rate minus gap by region";
bar.Data.DataTableReference = snapshot;
bar.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
bar.AutoConfigure();
bar.XAxis.Expression = `<[region]>`;
bar.YAxis.Expression = `Sum(${salesTable.NameEscapedForExpression}.[rate]) - Avg([gap_pct])`;
applyNumberFormat(bar.YAxis.Scale.Formatting, 1);
```

### Non-obvious points

- **`new NumberFormatter()` throws.** The constructor is documented `@deprecated, will throw at runtime`. Never call it. The canonical factory is `column.Properties.DataType.CreateLocalizedFormatter()` (encapsulated by `setColumnNumberFormat`), which returns `IDataFormatter` and is then narrowed via the strongly-typed `.Cast(NumberFormatter)` API method — which performs a real runtime type-check. Do **not** reach for `as unknown as NumberFormatter`; that compiles but bypasses the check and will fail silently if the underlying data type is wrong.
- **`column.Properties.Formatter.Clone()` also throws.** `Formatter` is typed as `IDataFormatter` and `Clone()` is not exposed to script — calling it raises `current.Clone is not a function` at runtime. Use the `CreateLocalizedFormatter()` factory above; do not try to clone the existing formatter.
- **`DecimalDigits` is silently ignored unless paired with `DecimalDigitsMode = Specific`.** The default `Auto` mode picks digits per value (yielding the familiar `12.00` / `1234.50` output). All four helpers set both fields together so the digit count is deterministic; if you go raw, you must set both yourself.
- **`Formatting` formatter slots are `null` on a new chart, so assign them.** The five `NumberFormatter` slots on `viz.YAxis.Scale.Formatting` (`IntegerFormatter`, `LongIntegerFormatter`, `RealFormatter`, `SingleRealFormatter`, `CurrencyFormatter`) are `null` after `AddNew()` + `AutoConfigure()` + `axis.Expression = …`; `null` means "use the column's format". Changing the formatters in the slots therefore does nothing: create a formatter and assign it. The three `apply*Format` helpers do this. Going raw, create each slot's formatter from **that slot's own data type**, and configure it before assigning it:

  ```typescript
  const usd = DataType.Real.CreateLocalizedFormatter().Cast(NumberFormatter);
  usd.Category = NumberFormatCategory.Currency;
  usd.CurrencyCultureName = "en-US";
  usd.DecimalDigitsMode = DecimalDigitsMode.Specific;
  usd.DecimalDigits = 0;
  usd.GroupSeparatorEnabled = true;
  bar.YAxis.Scale.Formatting.RealFormatter = usd; // Sum([Sales]) of a Real column is Real
  ```

  A formatter of another data type in a slot, such as a Real formatter in `IntegerFormatter`, fails a debug assertion in Spotfire (a modal dialog that stops a debug build), so never create every slot's formatter from one column's data type. Verified in Spotfire 74.0.
