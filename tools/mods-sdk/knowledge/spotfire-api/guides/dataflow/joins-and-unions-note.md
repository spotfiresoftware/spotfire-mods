---
name: "dataflow/joins-and-unions-note"
title: "Joins and Unions Note"
version: "1.0.0"
---

## Joins and Unions Note

**There is no `JoinTransformation` / `UnionTransformation` in the DataFlow API.** Joining or unioning two tables uses a different API in each phase — pick the one that matches where the code runs:

| Phase | Join (add columns) | Union (add rows) |
|-------|--------------------|------------------|
| **Insight** (no document mutation) | Multi-input Python data function via `executeMultiInputDataFunction` — the function takes both tables as `tables` inputs and returns the joined result. | Same — multi-input Python data function performs the union internally. |
| **Live Preview / Recommendation** (document mutation allowed) | `DataTable.AddColumns(dataSource, settings)` with `AddColumnsSettings(map, joinType, ignoredColumns)`. | `DataTable.AddRows(dataSource, settings)` with `AddRowsSettings(...)`. |

Notes:

- `DataTable.AddColumns` / `DataTable.AddRows` mutate an existing document table and therefore cannot be used in a read-only script (which only reads the document). In an action script they accept any `DataSource` — including a `DataTableDataSource` wrapping another document table, or a `DataFlow` built from one.
- The multi-input data-function workaround is the only join/union path available in a read-only script, and the only one that combines two `DataFlow` pipelines without materializing a document table first. See [datafunctions/best-practices.md](../datafunctions/best-practices.md). (`DataFunctionTransformation` is excluded for the same single-input reason — see [§ DataFunctionTransformation — do not use](transformations.md#datafunctiontransformation--do-not-use) for the canonical rule.)

### Worked example: join a per-entity metrics table onto its source

**Design-level pattern:** see [`join-flags-on-source.md`](../../../design-patterns/join-flags-on-source.md) for when to surface per-entity metric columns on the source table and what the TDD records about it.

When the recommendation phase has just materialized a per-entity metrics table (via `addOrReuseXxxTable` + `addPersistentDataFunction`) carrying categorisation flags and headline measures, and the source-bound visualizations need to categorise on those flags (`Color By [is_problem_well]`, `Trellis By [is_downtrend]`, `[gap_pct] > 0.25` filters), the clean answer is `DataTable.AddColumns(...)` with a `LeftOuterJoin` — called once per project, right after `ensureRelation(...)`. The relation alone propagates *marking* across the two tables but does **not** make the metric columns reachable from a source-bound axis: calc-column expressions on the source table are strictly single-table (`Lookup(..., [other_table].[col])` throws `Column 'other_table.col' refers to a non existing table` — the same single-table rule that bites data-function inputs, see datafunctions.md), and per-script `[<flag>_flag]` calc columns backed by `[id] IN (...)` literal sets duplicate state and drift on metrics refresh.

Six API gotchas show up the moment you reach for `AddColumns` from script — `api.d.ts` documents the shapes but not which overload to pick or how to construct the generic containers from ClearScript:

- **The map must be `Dictionary<DataColumnSignature, DataColumnSignature>`** — constructed via `new Dictionary(DataColumnSignature, DataColumnSignature)` per ClearScript's open-generic-instantiation convention. A plain `{}` or JavaScript `Map` throws.
- **The ignored-columns list must be `List<DataColumnSignature>`** — constructed via `new List(DataColumnSignature)`. A plain `[]` throws.
- **The `dataSource` argument is `DataSource`, not `DataTable`.** Wrap the right-hand table with `new DataTableDataSource(rightTable)` before passing it to `AddColumns`.
- **`JoinType.LeftOuterJoin` is a static readonly on the enum companion, not an instance constructor.** Read it as a value (`JoinType.LeftOuterJoin`); `new JoinType.LeftOuterJoin()` throws.
- **`AddColumnsSettings` has multiple overloads.** Pick the `(map, joinType, ignoredColumns)` overload whenever the destination table needs only a subset of the right-hand table's columns — the no-ignored-list overloads will copy every column on the right, ballooning the destination with internal scratch columns.
- **Never put the right-hand join key in the ignored-columns list.** Spotfire merges it with the destination's key by itself, so it does not duplicate the key. Ignoring it instead empties the destination table: no columns, no rows, and no error (verified in Spotfire 74.0).

**Idempotency probe.** `AddColumns` registers a *transformation node* on the destination table, so a second invocation would either throw on duplicate column names or silently stack a second join (data corruption). Before adding the join, pick one column the join is about to add, look it up on the destination via `TryGetValue`, and return early if it is already present. One probe column per join is enough — if any of the columns from the allow-list is already on the destination, the join was added on a prior invocation.

The six gotchas plus the idempotency probe are encapsulated in `ensureColumnsJoinedOntoTable` in [`utils/dataflow.ts`](../utils/dataflow.ts). The helper hard-codes `LeftOuterJoin` (see the callout below) and takes the join key + allow-list as arguments so no domain-specific constants bake into the helper itself:

```typescript
import { ensureColumnsJoinedOntoTable } from "../../utils/dataflow";
import { ensureRelation } from "../../utils/relations";

// Domain-specific allow-list lives in the same utility module as the
// per-entity-table materializer (see design-patterns/join-flags-on-source.md).
export const METRICS_SOURCE_FLAG_COLUMNS = [
    "is_underperformer", "is_downtrend", "is_problem_well",
    "gap_pct", "slope_pct_per_day", "daily_gap_bopd",
] as const;

// In the recommendation-phase action script, right after the per-entity
// table has been materialized and the relation registered:
ensureRelation(
    document, sourceTable, metricsTable,
    `[${sourceTable.Name}].[${wellIdColumn}] = [${metricsTable.Name}].[well_id]`,
);
ensureMetricsJoinedOnSource(sourceTable, metricsTable, wellIdColumn);

// Where ensureMetricsJoinedOnSource is the thin domain-scoped wrapper:
export function ensureMetricsJoinedOnSource(
    sourceTable: Spotfire.Dxp.Data.DataTable,
    metricsTable: Spotfire.Dxp.Data.DataTable,
    sourceWellIdColumn: string,
): boolean {
    return ensureColumnsJoinedOntoTable(
        sourceTable, metricsTable,
        { destinationKeyColumn: sourceWellIdColumn, rightKeyColumn: "well_id" },
        METRICS_SOURCE_FLAG_COLUMNS,
    );
}
```

The thin domain-scoped wrapper is optional — call sites that already know both column names can invoke `ensureColumnsJoinedOntoTable` directly. The wrapper exists in projects with five-plus action scripts so each call site reads the domain helper name (`ensureMetricsJoinedOnSource`) rather than re-stating the join shape, and so the domain-specific allow-list constant has exactly one source of truth.

**`LeftOuterJoin` vs `InnerJoin`.** The recommendation phase almost always wants `LeftOuterJoin` so destination rows without a matching right-hand row are preserved with null values in the joined columns. `InnerJoin` is correct only when the destination should hide rows the agent could not analyse — a deliberate design choice that belongs in the TDD, not a default. Picking `InnerJoin` to "clean up" missing rows silently drops them from every visualization bound to the destination table; user-facing visuals will then show different row counts before and after the agent runs, which is rarely what the engineer intends. The helper hard-codes `LeftOuterJoin` for this reason — when `InnerJoin` is the deliberate design, call `DataTable.AddColumns` directly at the call site (re-reading the five gotchas above) and record the choice under Assumptions in BRD.md per [`join-flags-on-source.md`](../../../design-patterns/join-flags-on-source.md).

**Downstream cascade — replace caller-supplied CSV-of-IDs filters with live flag predicates.** Once the per-entity flag columns are joined onto the source table, every consumer of the prior "read-only script computes a CSV of IDs → passes as a `String` script parameter → action script parses to `[<id>] IN (...)`" idiom becomes obsolete. Replace any CSV-of-IDs filter with a single-column boolean predicate against the joined flag column itself: `viz.Data.WhereClauseExpression = "[<flag>] = TRUE"`, or a disjunction like `"[is_underperformer] = TRUE OR [is_downtrend] = TRUE OR [is_problem_well] = TRUE"` when the action script targets the union of several flagged buckets. Three cascading simplifications follow:

- **Action manifest shrinks.** Every `String` parameter that carried a comma-separated ID list (top-N ids, union ids, accompanying `topN` counts) disappears from `mod-manifest.json`. Re-declare the affected `*Args` types in `src/env.d.ts` and the action's `*Parameters` interface accordingly; `npx mods-sdk build` regenerates the root `env.d.ts`.
- **Insight phase shrinks.** The CSV-building helpers (typical shape `(ids) => ids.map(q => '"' + q + '"').join(",")`) and the per-bucket `topUnderperformerIds` / `topDowntrendIds` / `allFlaggedIds` computations are no longer passed to any `CreateScriptInvocation(...)` arg map. Keep CSV-shaped values only when the **LLM card text** prompt context needs them (e.g. naming the top wells in the headline) — those stay confined to the insight script and never reach an action script.
- **Visuals become reactive to data-function refreshes.** The prior IN-list filter froze the chart to whichever entities happened to be flagged at the moment of the `CreateScriptInvocation` call. With the live flag-column filter, re-running the persistent data function with different thresholds flows through the registered `AddColumns` transformation node and re-categorises every visual automatically — the engineer does not have to re-invoke the insight agent. This is the primary user-facing benefit of the pattern.

Side-effect: **empty-set short-circuits become unnecessary.** The prior idiom often paired the CSV parameter with a `notifyInfo("No <bucket> detected") + return` early-exit when the IN-list parsed to empty. With the live flag predicate, the visual simply renders empty under the current thresholds — a deterministic signal to the engineer that no rows match — and re-populates when the thresholds widen. Drop the short-circuits unless the visualization being added is expensive enough that creating it without data is a real regression (rare).

Also drop any **single-table calc-column kludges** like `addOrUpdateCalculatedColumn(sourceTable, "is_problem_well_flag", "[well_id] IN (...)")` that existed only to dodge Spotfire's single-table calc-column rule. The joined flag column is a regular column on the source, so single-table axis / filter references just work without the calc-column workaround, and the "Circular reference found" parser rule that forced a different name for the calc column (e.g. `is_problem_well_flag` had to differ from the source-of-truth `is_problem_well`) is no longer triggered.
