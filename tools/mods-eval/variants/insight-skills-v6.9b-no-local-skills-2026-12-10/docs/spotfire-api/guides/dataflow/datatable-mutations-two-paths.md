---
name: "dataflow/datatable-mutations-two-paths"
title: "DataTable mutations: two paths"
version: "1.0.0"
---

## DataTable mutations: two paths

There are two distinct ways to add a calculated column to a `DataTable`, and they are **not interchangeable**.

### Path 1 — Inside an action script (ambient transaction)

Action scripts already run inside a Spotfire transaction. Use the in-transaction API:

```typescript
// Idempotent: returns true if added, false if the column already existed.
function ensureCalculatedColumn(
    table: Spotfire.Dxp.Data.DataTable,
    name: string,
    expression: string
): boolean {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (table.Columns.TryGetValue(name, out.out)) return false;
    table.Columns.AddCalculatedColumn(name, expression);
    return true;
}
```

`utils/dataflow.ts` exposes this as `addOrUpdateCalculatedColumn(table, name, expr)`.

### Path 2 — In a DataFlow pipeline (no ambient transaction)

When building a brand-new `DataTable` via `DataFlowBuilder`, or transforming a freshly-imported source, use `AddCalculatedColumnTransformation`:

```typescript
const { AddCalculatedColumnTransformation } = Spotfire.Dxp.Data.Transformations;
dfb.AddTransformation(new AddCalculatedColumnTransformation("Residual", `[Production] - [Forecast]`));
```

`utils/dataflow.ts` exposes the post-import variant as `addCalculatedColumnTransformation(table, name, expr)`.

### Why the distinction matters

Calling `table.AddTransformation(tx)` from inside an action script throws:

> Attempt to create a transaction snapshot inside a transient transaction

because `AddTransformation` opens its own transaction. The `Columns.AddCalculatedColumn` API does not — it cooperates with the ambient transaction.

### Calculated-column expression limits

`AddCalculatedColumn` expressions run against the **single owning table** and cannot reach into other tables. The restriction applies regardless of the wrapper — `First([Other].[col])`, `Lookup([key], [Other].[key], [Other].[col])`, and a bare `[Other].[col]` all fail the same way. The following constructs are rejected:

| Construct | Error | Why |
|-----------|-------|-----|
| `First([OtherTable].[col])` | `Column 'OtherTable.col' refers to a non existing table.` | `[Table].[col]` syntax works only in axis expressions, never in calculated-column expressions. |
| `Lookup([key], [OtherTable].[key], [OtherTable].[col])` | `Column 'OtherTable.col' refers to a non existing table.` | Same restriction — `Lookup(...)` does not escape the single-table rule; it is the most common LLM mistake when the goal is "copy a column from a related table". Materialize the join (option 1 below) instead. |
| Calc column named `foo` whose expression references `[foo]` (any source, including `[OtherTable].[foo]`) | `Circular reference found` | The calc-column parser treats any `[foo]` token as self-referential when the new column is also named `foo` — even when the reference is cross-table qualified. Always use a distinct name (e.g., `attr_foo`, `foo_flag`). |

A separate limit applies *after* the column exists: a column defined with `OVER ([key])` repeats per row of its group, so summing it across groups multiplies it by the group size (and the correcting divisor cannot be written inline — `Sum([m] / (Count() OVER ([k])))` is "not a valid expression"), and a `Case` classifier that mixes `OVER` terms with raw per-row terms assigns different classes to different rows of one entity. See [Entity-level columns on entity-period tables](entity-level-columns-on-entity-period-tables.md).

To surface values from a related table in a visualization:
1. **Materialize the join into a single supporting table** — in a read-only script via a multi-input Python data function, or in the action script via `DataTable.AddColumns()` (see [Joins and Unions Note](joins-and-unions-note.md)) — then bind the visual to the joined table; or
2. **Use a visualization that supports cross-table axis expressions** (axis expressions accept `[OtherTable].[col]` when a `Relation` exists); or
3. **Add a `Relation` for marking propagation only**, and accept that the details table cannot show columns from the other side.

See [action.md](../action/tableplot-details-tables--single-table-rule.md) for the TablePlot-specific consequence (every column in `TablePlot.TableColumns` must belong to the plot's own `DataTableReference`).

---
