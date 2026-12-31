---
name: "dataflow/joins-and-unions-note"
title: "Joins and Unions Note"
version: "2.0.0"
---

## Joins and Unions Note

**There is no `JoinTransformation` / `UnionTransformation` in the DataFlow API.** Joining or unioning two tables uses a
different API in each kind of script:

| Script | Join (add columns) | Union (add rows) |
|-------|--------------------|------------------|
| **Read-only script** (doesn't change the document) | Multi-input Python data function via `executeMultiInputDataFunction` — the function takes both tables as `tables` inputs and returns the joined result. | Same — the data function performs the union. |
| **Action script** | `DataTable.AddColumns(dataSource, settings)` with `AddColumnsSettings(map, joinType, ignoredColumns)`; `ensureColumnsJoinedOntoTable` wraps it. | `DataTable.AddRows(dataSource, settings)` with `AddRowsSettings(...)`. |

Notes:

- `DataTable.AddColumns` / `DataTable.AddRows` change an existing document table, so a read-only script cannot use
  them. In an action script they accept any `DataSource` — including a `DataTableDataSource` wrapping another document
  table, or a `DataFlow` built from one.
- The multi-input data function is the only join/union path in a read-only script, and the only one that combines two
  `DataFlow` pipelines without adding a document table first. See
  [datafunctions/best-practices.md](../datafunctions/best-practices.md). (`DataFunctionTransformation` is excluded
  for the same single-input reason — see
  [§ DataFunctionTransformation — do not use](transformations.md#datafunctiontransformation--do-not-use).)

### Worked example: join a per-entity table onto its source

**Design-level pattern:** see [`join-flags-on-source.md`](../../../design-patterns/join-flags-on-source.md) for when
to put per-entity columns on the source table.

An action script has built a per-entity table (with `addOrReplaceTable` or `addPersistentDataFunction`) that holds
flags and measures, and charts on the source table should color, trellis or filter by those flags. Join the columns
onto the source with `DataTable.AddColumns(...)` and a `LeftOuterJoin`, right after `ensureRelation(...)`. The
relation alone carries *marking* across the two tables but does **not** make the per-entity columns usable on a chart
of the source table, and a calculated column on the source cannot read another table
(`Lookup(..., [other_table].[col])` fails with `Column 'other_table.col' refers to a non existing table`).

Six API gotchas show up the moment you reach for `AddColumns` from script — `api.d.ts` documents the shapes but not which overload to pick or how to construct the generic containers from ClearScript:

- **The map must be `Dictionary<DataColumnSignature, DataColumnSignature>`** — constructed via `new Dictionary(DataColumnSignature, DataColumnSignature)` per ClearScript's open-generic-instantiation convention. A plain `{}` or JavaScript `Map` throws.
- **The ignored-columns list must be `List<DataColumnSignature>`** — constructed via `new List(DataColumnSignature)`. A plain `[]` throws.
- **The `dataSource` argument is `DataSource`, not `DataTable`.** Wrap the right-hand table with `new DataTableDataSource(rightTable)` before passing it to `AddColumns`.
- **`JoinType.LeftOuterJoin` is a static readonly on the enum companion, not an instance constructor.** Read it as a value (`JoinType.LeftOuterJoin`); `new JoinType.LeftOuterJoin()` throws.
- **`AddColumnsSettings` has multiple overloads.** Pick the `(map, joinType, ignoredColumns)` overload whenever the destination table needs only a subset of the right-hand table's columns — the no-ignored-list overloads will copy every column on the right, ballooning the destination with internal scratch columns.
- **Never put the right-hand join key in the ignored-columns list.** Spotfire merges it with the destination's key by itself, so it does not duplicate the key. Ignoring it instead empties the destination table: no columns, no rows, and no error (verified in Spotfire 74.0).

**Running it again.** `AddColumns` adds a transformation step to the destination table, so calling it again would
fail on duplicate column names or join a second time. `ensureColumnsJoinedOntoTable` in
[`utils/dataflow.ts`](../utils/dataflow.ts) joins only the columns the destination doesn't have yet, so a rerun with
the same columns does nothing and a rerun with more columns adds the new ones. It returns `{ added: string[] }`, or
`{ error }` when a key or a kept column is missing. It wraps the six gotchas above and hard-codes `LeftOuterJoin`:

```typescript
import { ensureColumnsJoinedOntoTable } from "../../utils/dataflow";
import { columnRef } from "../../utils/axes";
import { ensureRelation } from "../../utils/relations";

/** The per-entity columns the source table's charts use. */
export const ENTITY_FLAG_COLUMNS = ["is_below_target", "is_flagged", "gap_pct"] as const;

// sourceEntityColumn is the script's parameter naming the source table's entity column.
ensureRelation(
    document, sourceTable, entityTable,
    `${sourceTable.NameEscapedForExpression}.${columnRef(sourceEntityColumn)} = ${entityTable.NameEscapedForExpression}.[entity_id]`,
);
const joined = ensureColumnsJoinedOntoTable(
    sourceTable, entityTable,
    { destinationKeyColumn: sourceEntityColumn, rightKeyColumn: "entity_id" },
    ENTITY_FLAG_COLUMNS,
);
if ("error" in joined) return joined;
```

**`LeftOuterJoin` vs `InnerJoin`.** Use `LeftOuterJoin`, so source rows without a matching per-entity row are kept
with empty values in the joined columns. `InnerJoin` drops those rows from every chart on the source table, so the
charts show other row counts after the script runs. Use it only when the design says so, and then call
`DataTable.AddColumns` directly.

**Filter by the joined flag, not by a list of ids.** Once the flag columns are on the source table, a chart that should
show the flagged entities filters on the flag itself — `viz.Data.WhereClauseExpression = "[is_flagged] = TRUE"` — instead
of a read-only script computing a list of ids that the action script turns into `[id] IN (...)`. This removes the
id-list parameters from the manifest, keeps the chart right when the per-entity table is rebuilt with other thresholds,
and makes calculated columns like `[entity_id] IN (...)` unnecessary.
