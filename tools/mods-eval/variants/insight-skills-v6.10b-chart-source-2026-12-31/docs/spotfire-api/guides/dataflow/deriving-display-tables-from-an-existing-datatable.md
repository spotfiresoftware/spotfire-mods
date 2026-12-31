---
name: "dataflow/deriving-display-tables-from-an-existing-datatable"
title: "Deriving Display Tables from an Existing DataTable"
version: "1.0.0"
---

## Deriving Display Tables from an Existing DataTable

> **Design-level pattern:** see [`derived-display-table.md`](../../../design-patterns/derived-display-table.md) for when to apply this pattern and what the TDD must record (that the source table exists, which outputs are handed to action scripts, the action script's structure, an optional `build*DisplayTable` helper).

Action scripts that need a small derived/aggregated display table (KPI tile, summary bar, per-category total) **must** derive that table from an existing materialized DataTable via a fresh `DataFlowBuilder` rooted at `new DataTableDataSource(existingTable)`. Do **not** pass scalar values from a read-only script as action-script parameters and rebuild the table from them via `readRowsAsSbdfFileDataSource`.

Two failure modes that this rule prevents:

- The calculation that produced the values is invisible to the user — the display table appears in the document with no transformations and no lineage to the source data.
- The headline numbers are duplicated in the script (once as data-function output, again as scalars reduced from those rows), so any later change to the calculation must be made in two places.

Use this pattern instead (root the flow at the existing table, do **not** mutate it):

```typescript
import {
    addConstantColumn,
    addPivotTransformation,
} from "../../utils/dataflow";
import { addOrReplaceTable } from "../../utils/tables";

const { DataFlowBuilder, DataType } = Spotfire.Dxp.Data;
const { DataTableDataSource } = Spotfire.Dxp.Data.Import;
const { AddCalculatedColumnTransformation } = Spotfire.Dxp.Data.Transformations;

function buildKpiTable(
    document: Spotfire.Dxp.Application.Document,
    importContext: Spotfire.Dxp.Data.Import.ImportContext,
    sourceTable: Spotfire.Dxp.Data.DataTable,
): Spotfire.Dxp.Data.DataTable {
    const dfb = new DataFlowBuilder(new DataTableDataSource(sourceTable), importContext);

    // 1. Per-row indicators that the pivot will sum.
    dfb.AddTransformation(new AddCalculatedColumnTransformation(
        "Failed", `If([status] = "FAIL", 1, 0)`));
    dfb.AddTransformation(new AddCalculatedColumnTransformation(
        "Total", `[count]`));

    // 2. Constant identity column so the pivot collapses every source row
    //    into a single output row. `addConstantColumn` names the idiom.
    addConstantColumn(dfb, "_GroupAll", "ALL");

    // 3. Pivot — `addPivotTransformation` hides the .NET List ceremony AND
    //    removes the "put sums in ValueColumns and watch them silently
    //    disappear when CategoryColumns is empty" trap by signature.
    addPivotTransformation(dfb, {
        identity: [{ name: "_GroupAll", type: DataType.String }],
        transfer: [
            { name: "Failed", type: DataType.Integer, aggregation: "Sum" },
            { name: "Total",  type: DataType.Integer, aggregation: "Sum" },
        ],
        // transferNamingExpression defaults to "%T" — preserves original names.
    });

    // A fixed name: a rerun replaces the table's data, so the chart on it stays bound.
    return addOrReplaceTable(document, "KPI Snapshot", dfb.Build());
}
```

Bind a wide single-row output to a bar chart with the built-in column-names categorical axis:

```typescript
bar.XAxis.Expression = ``;
bar.YAxis.Expression =
    `Sum([Failed]) as [Failed], ` +
    `Sum([Total])  as [Total]`;
```

**Multi-row variant — one display row per category.** Drop the `addConstantColumn` call, drop `_GroupAll` from `identity`, and pass the category column instead:

```typescript
addPivotTransformation(dfb, {
    identity: [{ name: "entity_id", type: DataType.String }],
    transfer: [{ name: "units", type: DataType.Real, aggregation: "Sum" }],
});
```

The bar chart's `XAxis.Expression` then becomes `categoricalAxis("entity_id")` rather than the empty string.

**Cross-tab variant — categories spread into per-value columns.** Add a `category` and override `transferNamingExpression` so output column names include `%C` (otherwise per-category aggregations collide on a single column name):

```typescript
addPivotTransformation(dfb, {
    identity: [{ name: "month", type: DataType.Date }],
    category: [{ name: "entity_id", type: DataType.String }],
    transfer: [{ name: "units", type: DataType.Real, aggregation: "Sum" }],
    transferNamingExpression: "%T for %C",
});
```

**`PivotTransformation` with empty `CategoryColumns` — why this matters at the raw API level.** The `api.d.ts` comment for `ValueColumns` says "ignored if `CategoryColumns` is null or empty"; `TransferColumns` is the slot that survives. The `addPivotTransformation` helper enforces this by signature — there is no `valueColumns` option, only `transfer` — so callers can't put aggregations in the disappearing slot. If you reach for the raw `PivotTransformation` API instead, put the sums in `TransferColumns` directly; moving them to `ValueColumns` silently produces a one-column table.

**When this pattern does NOT apply.** If the rows you want to display are the **output of a Python data function**, use `addPersistentDataFunction` instead — see § "Handling Data Function Output by Phase" and the Insight/Action paired-helper convention in datafunctions.md. `readRowsAsSbdfFileDataSource` is reserved for the Insight phase (in-memory feed of data-function output rows into a follow-on `DataFlow`).

---
