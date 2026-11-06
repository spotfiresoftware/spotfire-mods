---
name: "action/tableplot-column-configuration"
title: "TablePlot Column Configuration"
version: "1.0.0"
---

## TablePlot Column Configuration

> **Design-level pattern:** see [`brs-to-tdd/patterns/detail-table.md`](../../../design-patterns/detail-table.md) for when the TDD must name the column list (Section 4 card preview, Section 5 action-script row) instead of leaving it to the code generator.

`TablePlot` uses `TableColumns` (a `TableColumnCollection`), not a simple `ColumnNames` list. **Default to configuring only the columns the TDD calls for** — a focused column set is easier for the user to scan than the whole schema. Add each column explicitly with `TableColumns.Add(...)` (or `AddRange(...)` for a batch); the order of the `Add` calls is the visual column order.

Do **not** rely on `AutoAddNewColumns = true` to seed columns: that flag only governs columns appended to the underlying table **after** it is set, so on its own it leaves `TableColumns` empty and the plot renders as a blank grid. Lint rule `W030` (`scripts/lint_typescript.py`) fires on any `Visuals.AddNew(TablePlot)`-bound variable with no `configureTablePlotColumns(<tp>, …)` call, no `TableColumns.Add(...)` / `AddRange(...)`, and no `AutoConfigure()` in the file; `AutoAddNewColumns` and `TableColumns.Clear()` alone do not satisfy it. The blank grid is easy to misread as "no rows matched the `WhereClauseExpression`" — check the column seeding before the data.

**Recommended:** `configureTablePlotColumns(tablePlot, table, columnNames)` from [`utils/visualization.ts`](../utils/visualization.ts) — it wraps the `Clear()` + `getColumnByName` loop so the correct form is the shortest form, and a typo in the TDD's column list throws with the available names instead of silently dropping a column.

```typescript
import { configureTablePlotColumns } from "../../utils/visualization";

const tbl = page.Visuals.AddNew(TablePlot);
tbl.Data.DataTableReference = myTable;
tbl.Data.WhereClauseExpression = `[status] = "active"`;

// Explicit column list from the TDD — list order is the displayed order.
configureTablePlotColumns(tbl, myTable, ["well_id", "phase", "production_bbl", "gap_pct"]);
```

**Raw API form** — what the helper does; use only when a call site needs something the helper does not expose:

```typescript
import { getColumnByName } from "../../utils/tables";

const columnNames = ["well_id", "phase", "production_bbl", "gap_pct"];
tbl.TableColumns.Clear();                                 // drop any defaults
for (const name of columnNames) {
    tbl.TableColumns.Add(getColumnByName(myTable, name)); // throws with available names if missing
}
```

**Fallbacks** (use only when the TDD genuinely calls for the whole schema):

- `tbl.AutoConfigure()` immediately after `Data.DataTableReference = ...` seeds `TableColumns` with every column currently on the table — pick this when the TDD says "show all columns" rather than naming a list.
- Combine `AutoConfigure()` (or an explicit `Add` loop) with `tbl.AutoAddNewColumns = true` only when the bound table's schema may grow at runtime and you want new columns surfaced automatically; `AutoAddNewColumns` does nothing on its own.
