---
name: "action/tableplot-details-tables--single-table-rule"
title: "TablePlot details tables — single-table rule"
version: "1.0.0"
---

## TablePlot details tables — single-table rule

`TablePlot.TableColumns.Add(col)` requires `col` to belong to the plot's own `Data.DataTableReference`. Passing a column from any other `DataTable` throws:

> The column needs to belong to the datatable of the table plot

This rule is stricter than other visual types: a `BarChart` or `LineChart` axis expression can reference `[OtherTable].[col]` when a `Relation` exists between the two tables, but `TablePlot.TableColumns` cannot.

```typescript
// Wrong — fc lives on `attributesTable`, not on `supportingTable`.
tablePlot.Data.DataTableReference = supportingTable;
const fcOut = OutParam.create(Spotfire.Dxp.Data.DataColumn);
attributesTable.Columns.TryGetValue("field", fcOut.out);
tablePlot.TableColumns.Add(fcOut.value!); // throws at runtime
```

When the details table needs to surface values from a related table, pick one of these strategies (in order of preference):

1. **Pre-join into a single supporting table.** Materialize one supporting table that already contains the related columns, then bind the `TablePlot` to that table. There is no `JoinTransformation` in the DataFlow API — use the phase-appropriate join surface (see [dataflow.md § Joins and Unions Note](../dataflow/joins-and-unions-note.md)): a multi-input Python data function in a read-only script, or `DataTable.AddColumns()` in the action script. This is consistent with the "data pipeline parity" rule in dataflow.md.
2. **Use a visualization that supports cross-table axis expressions.** `BarChart`, `LineChart`, `MapChart`, `CrossTablePlot`, etc. accept `[OtherTable].[col]` in axis / color / where-clause expressions when a `Relation` exists. Reserve `TablePlot` for the single-table case.
3. **Add a `Relation` for marking propagation only.** When the cross-table columns are not essential to the details table, omit them and rely on the `Relation` (created via `utils/relations.ts` → `ensureRelation`) to keep related visuals in sync as the user marks rows.

**What does not work:** adding a calculated column on the plot's table that references the other table (`First([OtherTable].[col])`). Calculated-column expressions are single-table and throw "Column 'OtherTable.col' refers to a non existing table". See [dataflow.md](../dataflow/datatable-mutations-two-paths.md) for the full rule and for the related "Circular reference found" pitfall when the calc-column name shadows a referenced column.
