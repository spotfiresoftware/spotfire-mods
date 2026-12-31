---
name: "action/tableplot-column-configuration"
title: "TablePlot Column Configuration"
version: "1.0.0"
---

## TablePlot Column Configuration

> **Design-level pattern:** see [`detail-table.md`](../../../design-patterns/detail-table.md) for when the design must name the column list.

`TablePlot` uses `TableColumns` (a `TableColumnCollection`), not a simple `ColumnNames` list. **Default to configuring only the columns the design calls for** — a focused column set is easier for the user to scan than the whole schema. Add each column explicitly with `TableColumns.Add(...)` (or `AddRange(...)` for a batch); the order of the `Add` calls is the visual column order.

Do **not** rely on `AutoAddNewColumns = true` to seed columns: that flag only governs columns appended to the underlying table **after** it is set, so on its own it leaves `TableColumns` empty and the plot renders as a blank grid. The blank grid is easy to misread as "no rows matched the `WhereClauseExpression`" — check the column seeding before the data.

**Recommended:** `configureTablePlotColumns(tablePlot, table, columnNames)` from [`utils/tablePlot.ts`](../utils/tablePlot.ts) — it wraps the `Clear()` + `Add` loop so the correct form is the shortest form. A name the table doesn't have returns `{ error }` with the table's columns, before the plot is changed, instead of silently dropping a column.

```typescript
import { configureTablePlotColumns } from "../../utils/tablePlot";

const tbl = page.Visuals.AddNew(TablePlot);
tbl.Title = "Active orders";
tbl.Data.DataTableReference = myTable;
tbl.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
tbl.Data.WhereClauseExpression = `[status] = "active"`;

// Explicit column list from the design (or the script's column parameters) — list order is the displayed order.
const configured = configureTablePlotColumns(tbl, myTable, ["entity_id", "region", "amount", "gap_pct"]);
if (configured) return configured; // { error }
```

**Raw API form** — what the helper does; use only when a call site needs something the helper does not expose:

```typescript
import { tryGetColumnByName } from "../../utils/tables";

const columnNames = ["entity_id", "region", "amount", "gap_pct"];
tbl.TableColumns.Clear();                                 // drop any defaults
for (const name of columnNames) {
    const column = tryGetColumnByName(myTable, name);     // null when the table has no such column
    if (column != null) tbl.TableColumns.Add(column);
}
```

**Fallbacks** (use only when the design calls for every column):

- `tbl.AutoConfigure()` immediately after `Data.DataTableReference = ...` seeds `TableColumns` with every column currently on the table — pick this when the design says "show all columns" rather than naming a list.
- Combine `AutoConfigure()` (or an explicit `Add` loop) with `tbl.AutoAddNewColumns = true` only when the bound table's schema may grow at runtime and you want new columns surfaced automatically; `AutoAddNewColumns` does nothing on its own.
