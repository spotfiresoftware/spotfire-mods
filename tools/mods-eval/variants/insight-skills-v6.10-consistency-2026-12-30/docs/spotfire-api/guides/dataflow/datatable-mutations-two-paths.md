---
name: "dataflow/datatable-mutations-two-paths"
title: "DataTable mutations: two paths"
version: "1.0.0"
---

## DataTable mutations: two paths

There are two ways to add a calculated column, and they give different results.

### Path 1 — A calculated column on an existing table

To add a column the user sees in an existing table, use `addOrUpdateCalculatedColumn(table, name, expression)` from
`utils/dataflow.ts`. It wraps `Columns.AddCalculatedColumn`, and it is safe to run again: it adds the column, updates
its expression when it changed, or leaves it alone. It returns `"added"`, `"updated"`, `"unchanged"` or
`{ error }`. An invalid expression makes `AddCalculatedColumn` throw and still leaves the column in the table
(checked in Spotfire); the helper removes it and returns `{ error }`. It also returns `{ error }` when a column of that
name exists that is not a calculated column.

```typescript
import { addOrUpdateCalculatedColumn } from "../../utils/dataflow";

const result = addOrUpdateCalculatedColumn(table, "Margin", `[Sales] - [Cost]`);
if (typeof result === "object") return result; // { error }
```

### Path 2 — In a DataFlow pipeline

When building a new `DataTable` with a `DataFlowBuilder`, use `AddCalculatedColumnTransformation`:

```typescript
const { AddCalculatedColumnTransformation } = Spotfire.Dxp.Data.Transformations;
dfb.AddTransformation(new AddCalculatedColumnTransformation("Residual", `[Actual] - [Forecast]`));
```

`utils/dataflow.ts` exposes the variant for an existing table as `addCalculatedColumnTransformation(table, name, expr)`:
it adds a transformation step to the table's data, which the user sees under the table's source information.

### Transient transactions

`table.AddTransformation(tx)` works in an action script, under `run_verification` and when Spotfire's assistant runs
the script (checked in Spotfire). It throws "Attempt to create a transaction snapshot inside a transient transaction"
only inside a transient transaction, which Spotfire uses for previews. If `run_verification` ever reports that error,
verify the script end to end instead, as the instructions' Level 3 says.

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
