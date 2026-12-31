---
name: derived-display-table
title: Derived Display Table from an Existing DataTable
---
# Pattern: Derived Display Table from an Existing DataTable

## Rules

The key considerations of this pattern; the sections below explain them.

- **First, check that a chart of the source table can't show it.** Axis aggregation (`Sum([col])`, `Count()`), the where clause and a joined or related column cover most charts, and need no table (`spotfire-pages-and-charts` skill, What a chart reads).
- **The calculation must be auditable, scalars hide it.** The whole pattern exists because passing the headline numbers as scalar action-script parameters and re-importing them via `readRowsAsSbdfFileDataSource` produces a display table with no transformations and no lineage — the user cannot see how the numbers were derived or which source rows contributed. Rooting the derivation at the typed source DataTable instead exposes every step under *Data > Source Information*.
- **Lineage is the user-visible payoff.** When the display table is derived via a DataFlow rooted on the source, the user can audit the transformations under *Data > Source Information* and see exactly which per-row column drove each headline number. The scalar-reduction route produces a display table with no transformations — the calculation is invisible.
- **Do not pass the headline numbers as data parameters; pass column names and the source table.** The read-only script still computes the counts (for the skill's reply); they are just not handed to the action script as the *data* the viz is bound to. The action script re-derives them from the source table, using the same column parameters. This is the same shape [`read-only-analysis.md`](read-only-analysis.md) enforces for full metric pipelines — and the column names reach the action script as parameters, per [roles, not names](roles-not-names.md).
- **`PivotTransformation` collapses with a constant identity column.** To reduce N source rows to one display row, add an `AddCalculatedColumnTransformation` named `_GroupAll` with expression `"ALL"`, then make `_GroupAll` the only `IdentityColumns` entry on the pivot. Empty `CategoryColumns`. Put the sums in `TransferColumns` — moving them to `ValueColumns` silently produces a one-column table because `ValueColumns` is ignored when `CategoryColumns` is empty.
- **A fixed name, rebuilt in place.** Like every table a mod builds, a display table has a fixed name and is added with `addOrReplaceTable` (`utils/tables.ts`): a rerun replaces its data, so the chart on it stays bound and no second table appears. Never `Tables.CreateUniqueName`.
- **When the display table is multi-row (per category, per bucket), keep the categorical column.** Drop the `_GroupAll` constant and make the category column the `IdentityColumns` entry. `TransferColumns` still carries the sums. The bar chart's `XAxis.Expression` then becomes `categoricalAxis(categoryColumn)` rather than the empty string.
- **When the source table itself does not yet exist,** an action script first materialises it (for example via `addPersistentDataFunction`); the drill-down that applies this pattern runs after it.
- **After `addOrReplaceTable(document, name, dfb.Build())` returns, apply column-level formatting per [`visualization-number-formatting.md`](visualization-number-formatting.md).** The derived table is the mod's own and follows the column-level rule — set the format on the typed numeric columns produced by the Pivot's `TransferColumns` immediately after materialisation, in the same action script. Every chart later bound to those columns then renders with the right format without re-applying it per chart.

## When to use

Apply this pattern when **all** of these are true:

- An action script needs a **small derived or aggregated table** to bind a visualization to — a KPI bar of headline counts, a per-category total, a sparkline of an aggregated trend, a box-plot of a derived score, a donut of bucket shares.
- The **per-row source data already exists (or can be materialised) as a `DataTable`** in the document — typically the per-entity table a read-only script already reduced to the headline numbers, the detail table a marking-dashboard already adds, or a supporting table the cross-phase DataFlow pattern produced.
- The visualization's axes will aggregate numerically (`Sum`, `Avg`, `Median`, …) or reference typed columns (dates, integers, reals).

The symptom that should make you reach for this pattern: a read-only script has reduced a per-entity table to a handful of scalar numbers, and the drill-down action script needs a visualization that displays those numbers. When transformations on the source table can compute the numbers, passing them to the action script as parameters and rebuilding a tiny table from them is the wrong route: the table has no lineage to the source data, so the user can't see how the numbers came about. When they can't (the script computed them, e.g. a fit or a ranking with logic no transformation has), write them with `writeTable` from `utils/tables.ts`, which keeps the column types; see the `spotfire-pages-and-charts` skill.

It does **not** apply when:

- The rows to display are the **output of a Python data function** — use `addPersistentDataFunction` instead (see [Persistent data function — single output](../spotfire-api/guides/datafunctions/persistent-data-function--single-output.md)).
- The visualization can bind directly to the per-row source table with axis-expression aggregation (`Sum([col])`, `Count()`) — no derived table is needed.
- The chart is a row-level scatter / line on the source data itself.
- The user's **source table is the bound table** and only needs *augmentation* with categorisation flags or headline measures from an agent-produced per-entity table — that is the inverse shape and is governed by [`join-flags-on-source.md`](join-flags-on-source.md). Reach for this pattern only when the visualization needs a re-shaped table entirely; reach for `join-flags-on-source.md` when the source table stays as-is and only gains additional columns.

## API touch-points

- Fresh `DataFlowBuilder` rooted at `new DataTableDataSource(existingTable)` + `AddCalculatedColumnTransformation` + `PivotTransformation` with `IdentityColumns = [constant column]` and `TransferColumns = [...sums]` (the canonical worked example) → [Deriving Display Tables from an Existing DataTable](../spotfire-api/guides/dataflow/deriving-display-tables-from-an-existing-datatable.md)
- `addConstantColumn(dfb, "_GroupAll", "ALL")` and `addPivotTransformation(dfb, { identity, category?, transfer })` helpers in `utils/dataflow.ts` — name the "collapse trick" idiom and remove the `ValueColumns`-vs-`TransferColumns` silent-failure trap by signature → [Deriving Display Tables from an Existing DataTable](../spotfire-api/guides/dataflow/deriving-display-tables-from-an-existing-datatable.md)
- The `readRowsAsSbdfFileDataSource` route this displaces (a read-only-script helper whose output has no lineage back to the source DataTable) → [Executing data functions](../spotfire-api/guides/dataflow/executing-data-functions-with-multiple-inputsoutputs.md)
- Wide single-row binding for bar / donut visualizations (empty `XAxis.Expression`, comma-separated `Sum([col]) as [col]` in `YAxis.Expression`) → [Deriving Display Tables from an Existing DataTable](../spotfire-api/guides/dataflow/deriving-display-tables-from-an-existing-datatable.md) (closing bar-chart binding example)
- `categoricalAxis` helper for per-category aggregations when the display table has multiple rows (one per category) → [Categorical vs continuous axes](../spotfire-api/guides/action/categorical-vs-continuous-axes--choose-the-right-wrapping.md)
- Persistent data-function materialisation (`addPersistentDataFunction`) when the display rows are data-function output, not a DataTable reduction → [datafunctions/best-practices.md](../spotfire-api/guides/datafunctions/best-practices.md)
