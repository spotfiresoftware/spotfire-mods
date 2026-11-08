---
name: derived-display-table
title: Derived Display Table from an Existing DataTable
kind: architecture
version: 1.0.0
brs_triggers:
- an action script needs a small derived or aggregated table to bind a visualization to
- the **per-row source data already exists
- the visualization's axes will aggregate numerically
- the rows to display are the output of a python data function
- the visualization can bind directly to the per-row source table with axis-expression aggregation
- the chart is a row-level scatter / line on the source data itself
tdd_sections_affected:
- '1.4'
- '4'
- '5'
- '8'
implements:
- snippet: dataflow/deriving-display-tables-from-an-existing-datatable.md
- snippet: dataflow/executing-data-functions-with-multiple-inputsoutputs.md
  anchor: handling-data-function-output-by-phase
- snippet: action/_topic.md
- snippet: datafunctions/choosing-the-execution-pattern-by-phase.md
related_patterns:
- join-flags-on-source
- bootstrap-recommendation
- read-only-analysis
- visualization-number-formatting
industries: []
---
# Pattern: Derived Display Table from an Existing DataTable

## When to use

Apply this pattern when **all** of these are true:

- An action script needs a **small derived or aggregated table** to bind a visualization to — a KPI bar of headline counts, a per-category total, a sparkline of an aggregated trend, a box-plot of a derived score, a donut of bucket shares.
- The **per-row source data already exists (or can be materialised) as a `DataTable`** in the document — typically the per-entity table the insight phase already reduced to the headline numbers, the detail table a marking-dashboard already adds, or a supporting table the cross-phase DataFlow pattern produced.
- The visualization's axes will aggregate numerically (`Sum`, `Avg`, `Median`, …) or reference typed columns (dates, integers, reals).

The symptom that should make you reach for this pattern: the insight phase has reduced a per-entity table to a handful of scalar numbers, and the drill-down action script needs a visualization that displays those numbers. The naive route — pass the scalars to the action script as `ActionModScriptArgumentLiteral` parameters and rebuild a tiny table from them — is the wrong route. It produces a String-typed display table with no transformations and no lineage to the source data, and any numeric axis expression on it fails at runtime.

It does **not** apply when:

- The rows to display are the **output of a Python data function** — use `addPersistentDataFunction` instead (see snippets/datafunctions.md § Persistent Data Functions).
- The visualization can bind directly to the per-row source table with axis-expression aggregation (`Sum([col])`, `Count()`) — no derived table is needed.
- The chart is a row-level scatter / line on the source data itself.
- The user's **source table is the bound table** and only needs *augmentation* with categorisation flags or headline measures from an agent-produced per-entity table — that is the inverse shape and is governed by [`join-flags-on-source.md`](join-flags-on-source.md). Reach for this pattern only when the visualization needs a re-shaped table entirely; reach for `join-flags-on-source.md` when the source table stays as-is and only gains additional columns.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | The per-row source `DataTable` exists in the document at the moment the action script runs — either it was already present, or a bootstrap action script (see `bootstrap-recommendation.md`) or the analytical pass (see [`read-only-analysis.md`](read-only-analysis.md)) materialises it first. Record which. |
| Section 4 (Agent details) | The insight phase's "Outputs handed to action scripts" column **must not list the display-bound numbers as scalar parameters**. It lists the resolved column names, the source-table reference, and any filter/threshold parameters that drove the reduction. The scalar counts may still be passed for use in the card title / description text, but not as the data feed for a viz. |
| Section 5 (Action scripts) | Each affected action script roots a fresh `DataFlowBuilder` at `new DataTableDataSource(sourceTable)` and adds `AddCalculatedColumnTransformation` for per-row indicators plus a `PivotTransformation` (with `IdentityColumns = [constant column]` and the sums declared as `TransferColumns`) to collapse to the display shape. Section 5 must name the source table and the resulting display table's `CreateUniqueName(...)` prefix. |
| Section 5 ("Shared Data Pipelines") | When the source `DataTable` is the supporting table produced by [`read-only-analysis.md`](read-only-analysis.md), the display-table derivation is a **second consumer** of that pipeline — record it as such, not as an independent pipeline. |
| Section 8 (Utilities) | When more than one action script derives a display table from the same source — or the same derivation appears across siblings — extract a `build<Name>DisplayTable(document, importContext, sourceTable)` helper in `src/utils/<domain>.ts` next to any existing `*DataFlow` builder. Single-use derivations stay inline in the action script. |

## API touch-points

- Fresh `DataFlowBuilder` rooted at `new DataTableDataSource(existingTable)` + `AddCalculatedColumnTransformation` + `PivotTransformation` with `IdentityColumns = [constant column]` and `TransferColumns = [...sums]` (the canonical worked example) → [snippets/dataflow.md § Deriving Display Tables from an Existing DataTable](../spotfire-api/guides/dataflow/deriving-display-tables-from-an-existing-datatable.md)
- `addConstantColumn(dfb, "_GroupAll", "ALL")` and `addPivotTransformation(dfb, { identity, category?, transfer })` helpers in `utils/dataflow.ts` — name the "collapse trick" idiom and remove the `ValueColumns`-vs-`TransferColumns` silent-failure trap by signature → [snippets/dataflow.md § Deriving Display Tables from an Existing DataTable](../spotfire-api/guides/dataflow/deriving-display-tables-from-an-existing-datatable.md)
- The `readRowsAsSbdfFileDataSource` anti-pattern this displaces (Insight-phase-only helper whose output has no lineage back to the source DataTable) → [snippets/dataflow.md § Handling Data Function Output by Phase](../spotfire-api/guides/dataflow/executing-data-functions-with-multiple-inputsoutputs.md#handling-data-function-output-by-phase) ("Insight-phase only" callout, second paragraph)
- Wide single-row binding for bar / donut visualizations (empty `XAxis.Expression`, comma-separated `Sum([col]) as [col]` in `YAxis.Expression`) → [snippets/dataflow.md § Deriving Display Tables from an Existing DataTable](../spotfire-api/guides/dataflow/deriving-display-tables-from-an-existing-datatable.md) (closing bar-chart binding example)
- `categoricalAxis` helper for per-category aggregations when the display table has multiple rows (one per category) → snippets/action.md § Categorical vs continuous axes
- Persistent data-function materialisation (`addPersistentDataFunction`) when the display rows are data-function output, not a DataTable reduction → snippets/datafunctions.md § Choosing the execution pattern by phase

## Key considerations

- **The calculation must be auditable, scalars hide it.** The whole pattern exists because passing the headline numbers as scalar action-script parameters and re-importing them via `readRowsAsSbdfFileDataSource` produces a display table with no transformations and no lineage — the user cannot see how the numbers were derived or which source rows contributed. Rooting the derivation at the typed source DataTable instead exposes every step under *Data > Source Information*.
- **Lineage is the user-visible payoff.** When the display table is derived via a DataFlow rooted on the source, the user can audit the transformations under *Data > Source Information* and see exactly which per-row column drove each headline number. The scalar-reduction route produces a display table with no transformations — the calculation is invisible.
- **Do not pass the headline numbers as data parameters; pass column names and the source table.** The insight phase still computes the counts (for the card title and description text); it just does not hand those counts to the action script as the *data* the viz is bound to. The action script re-derives them from the source table using the same column-resolution rules. This is the same shape [`read-only-analysis.md`](read-only-analysis.md) enforces for full metric pipelines — and the resolved column names must flow through `ActionModScriptArgumentLiteral` per the `../../_shared/dynamic-resolution.md` rule.
- **`PivotTransformation` collapses with a constant identity column.** To reduce N source rows to one display row, add an `AddCalculatedColumnTransformation` named `_GroupAll` with expression `"ALL"`, then make `_GroupAll` the only `IdentityColumns` entry on the pivot. Empty `CategoryColumns`. Put the sums in `TransferColumns` — moving them to `ValueColumns` silently produces a one-column table because `ValueColumns` is ignored when `CategoryColumns` is empty.
- **Reuse vs uniqueness, opposite of the cross-phase rule.** Unlike [`read-only-analysis.md`](read-only-analysis.md) (deterministic name, reused across clicks), small display tables are typically **one-shot per chart** — use `Tables.CreateUniqueName("KPI Snapshot")` so re-clicking the card produces a fresh display table next to a fresh chart. The source table they are derived from is the one that gets the deterministic-name + idempotent treatment.
- **When the display table is multi-row (per category, per bucket), keep the categorical column.** Drop the `_GroupAll` constant and make the category column the `IdentityColumns` entry. `TransferColumns` still carries the sums. The bar chart's `XAxis.Expression` then becomes `categoricalAxis(categoryColumn)` rather than the empty string.
- **When the source table itself does not yet exist** (the insight pass concluded "data not yet materialised"), this pattern composes with `bootstrap-recommendation.md`: the bootstrap card materialises the source via `addPersistentDataFunction`, and a subsequent agent run is what produces the analytical cards whose drill-downs apply this pattern.
- **After `Tables.Add(name, dfb.Build())` returns, apply column-level formatting per [`visualization-number-formatting.md`](visualization-number-formatting.md).** The derived table is agent-owned and inherits the column-level rule — set the format on the typed numeric columns produced by the Pivot's `TransferColumns` immediately after materialisation, in the same action script. Every chart later bound to those columns then renders with the right format without re-applying it per chart.
