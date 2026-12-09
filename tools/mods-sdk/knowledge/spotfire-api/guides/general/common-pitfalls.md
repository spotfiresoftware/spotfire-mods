---
name: "general/common-pitfalls"
title: "Common Pitfalls"
version: "1.0.0"
---

## Common Pitfalls

| Mistake | Correct approach |
|---------|-----------------|
| `document.Data.Tables.Item(name)` | `TryGetValue(name, OutParam)` — `.Item()` is not callable |
| `Spotfire.Dxp.Framework.NotificationService` | `Spotfire.Dxp.Framework.ApplicationModel.NotificationService` |
| `new UnpivotTransformation(args...)` | No-arg constructor + property setters |
| `Relations.Add(t1, col1, t2, col2, keyType)` | `Relations.Add(t1, t2, "[T1].[col] = [T2].[col]")` — expression string with qualified table.column on both sides |
| `visual.As(ScatterPlot)` after `AddNew` | `AddNew(ScatterPlot)` returns the concrete type directly |
| `visual instanceof BarChart` (any `Spotfire.Dxp.*` class) | Throws `TypeError: Function has non-object prototype 'undefined' in instanceof check` — API classes are type tokens. Use `visual.TypeId === VisualTypeIdentifiers.BarChart` + `visual.As(BarChart)`. See [document-nodes-are-wrappers.md](document-nodes-are-wrappers.md). |
| `viz.Data.DataTableReference !== sourceTable` (reference compare of a document node) | Silently wrong — accessors hand back a fresh wrapper per access. Compare a stable key: `isBoundToTable(viz, table)` from `utils/visualContext.ts` or `a.Name === b.Name`. |
| `page.Visuals.AddNew(BarChart)` with the axes set by hand and no `AutoConfigure()` | The chart has no marking: the user can't select in it (only `AutoConfigure()` sets the default marking). Also set `Data.MarkingReference = document.Data.Markings.DefaultMarkingReference` (or the marking the design gives it) |
| `ActivePageReference.Visuals...` without null check | `ActivePageReference` is nullable — always check |
| `MapChart` from `Spotfire.Dxp.Application.Visuals` | `Spotfire.Dxp.Application.Visuals.Maps.MapChart` |
| `page.Visuals.AddNew(VisualTypeIdentifiers.MapChart)` | `page.Visuals.AddNew(VisualTypeIdentifiers.MapChart2)` — identifier has a `2` suffix |
| `console.warn(...)` / `console.error(...)` | Only `console.log` exists in the Action Mods runtime |
| `new ActionModScriptInvocation(...)` | `utils.CreateScriptInvocation("script-id", { ... })` (see [general-patterns.md](../general-patterns/creating-script-invocations.md)) |
| `tablePlot.TableColumns.Add(col)` where `col` is from a different `DataTable` | `TableColumns.Add` requires the column to belong to the plot's own `DataTableReference`. Throws "The column needs to belong to the datatable of the table plot". Either bind the plot to the column's table, materialize a join into a single table first, or drop the cross-table column. See [dataflow.md](../dataflow/datatable-mutations-two-paths.md) and [action.md](../action/tableplot-details-tables--single-table-rule.md). |
| `table.AddTransformation(tx)` inside an action script | Throws "Attempt to create a transaction snapshot inside a transient transaction". Use `table.Columns.AddCalculatedColumn(name, expr)` instead — it cooperates with the script's ambient transaction. |
| Calculated column whose expression uses `[OtherTable].[col]` | Throws "Column 'OtherTable.col' refers to a non existing table". Calc-column expressions are single-table; `[Table].[col]` syntax is axis-only. Materialize the join in DataFlow or move the cross-table reference to an axis expression. |
| Calculated column named `foo` referencing `[foo]` (in any expression) | Throws "Circular reference found". The parser treats any `[foo]` reference as self-referential when the new column is also named `foo`. Use a distinct prefixed name (e.g., `attr_foo`). |
