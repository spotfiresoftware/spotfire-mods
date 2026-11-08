---
name: details-on-demand-choice
title: Drill-Down Choice — Details Panel vs Details Visualization vs On-Demand Table
kind: architecture
version: 1.0.0
brs_triggers:
  - drill into the rows behind the insight
  - click a summary to see the detail rows
  - see everything about the currently marked entity
  - the source is too large to load all rows up front
  - the detail table should re-query the database per selection
tdd_sections_affected:
  - '1.4'
  - '4'
  - '5'
implements:
  - snippet: dataflow/on-demand-data-table-configuration.md
  - snippet: action/tableplot-details-tables--single-table-rule.md
  - snippet: action/coordinating-markings-across-visualizations.md
related_patterns:
  - detail-table
  - marking-dashboard
  - read-only-analysis
industries: []
---
# Pattern: Drill-Down Choice — Details Panel vs Details Visualization vs On-Demand Table

## When to use

Apply this pattern when the BRS mentions:

- "Drill into the rows behind the insight" (any drill-down request)
- "Click a summary to see the detail rows"
- "See everything about the currently marked entity"
- "The source is too large to load all rows up front"
- "The detail table should re-query the database per selection"

The symptom that should make you reach for this pattern: the mod
builds a custom details visualisation every time when the built-in
Details on Demand panel would do; or in-memory-loads a huge source
table so it can drill into it, when on-demand loading would let the
detail rows arrive per-selection.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Records which of the **three drill-down mechanisms** applies (see the choice matrix below): (a) built-in Details on Demand panel, (b) user-created details visualisation, (c) on-demand DataTable. Records the **source-size envelope** — how many rows the source can plausibly return per selection — since that drives the choice between in-memory + panel/visualisation vs on-demand re-query. |
| Section 4 (Agent details) | The agent's card describes the drill-down mechanism the user will experience — clicking the card triggers a marking, then the panel/visualisation/on-demand-table reacts. Cites which visualisation is the *source* of the marking (the one the user clicks) and where the detail appears. |
| Section 5 (Action scripts) | For (a) — no script changes beyond enabling the panel via the sidebar toggle (nothing programmatic). For (b) — script creates a details visualisation via `Visuals.AddNew<T>()` and wires its `Data.Limit data using marking` to the source marking; single-table constraint applies. For (c) — the user creates the on-demand DataTable and its trigger in Spotfire (a manual setup step the TDD records), because scripts cannot create on-demand operations or bind their inputs; the script finds the table by name and can refresh it. |

## Choice matrix

| Requirement | Choose |
|---|---|
| Generic "show me the marked rows" with no custom framing | Built-in Details on Demand panel |
| Custom detail visualisation (bar chart, line chart, cross-table) reacting to the marking | User-created details visualisation |
| Detail rows must come from the *source* per selection (source too big to import) | On-demand DataTable |
| Detail rows are always the same rows (already in memory) but filtered by marking | User-created details visualisation |
| Streaming source, live-updating detail per marking change | On-demand DataTable |
| Detail chart needs to bind to a different DataTable than the source | User-created details visualisation with `DataRelation` |

## API touch-points

- User-created details visualisation — single-table rule and marking wiring → [snippets/action.md § TablePlot details tables — single-table rule](../spotfire-api/guides/action/tableplot-details-tables--single-table-rule.md)
- Marking-consumption pattern (source-viz → details-viz) → [snippets/action.md § Coordinating Markings Across Visualizations](../spotfire-api/guides/action/coordinating-markings-across-visualizations.md)
- On-demand DataTables — what a script can and cannot do → [snippets/dataflow.md § On-Demand Data Table Configuration](../spotfire-api/guides/dataflow/on-demand-data-table-configuration.md)
- Detail visualisations often re-use a shared DataFlow with their source → governed by [`read-only-analysis.md`](read-only-analysis.md)
- Basic `TablePlot` detail table (row-grid drill-down) → governed by [`detail-table.md`](detail-table.md)
- Multiple linked visualisations across the drill flow → governed by [`marking-dashboard.md`](marking-dashboard.md)

## Key considerations

Design-level only.

- **The built-in panel is under-used.** The Details on Demand
  panel needs zero configuration — it always shows a `Table`
  view of the currently active visualisation's marked rows. For
  "show me the raw rows I just marked", the panel is enough; a
  custom details visualisation is over-engineering. Reach for a
  custom visualisation only when the BRS wants a *specific*
  detail view (a chart type, a curated column subset, a
  computed measure) that the panel can't provide.
- **On-demand is architectural, not additive.** Choosing an
  on-demand DataTable means the source is queried per marking /
  filter change. That's a load-method commitment at the
  DataTable level — you can't toggle a table between in-memory
  and on-demand mid-mod. Record the choice in Section 1.4, and
  the on-demand table and its trigger as a manual setup step for
  the user: a script cannot create on-demand operations.
- **Row-count envelope drives the choice.** Below ~100 K rows
  total, in-memory + marking-linked details visualisation is
  fastest and simplest. Above that, on-demand starts to pay
  back — the detail-per-selection query returns much less than
  the full source. Above ~10 M rows, on-demand is essentially
  the only viable option; the source can't be imported.
- **DataRelation is the escape valve for cross-table detail.**
  When the detail chart binds to a different DataTable than the
  source (e.g., events source + attributes detail), register a
  `DataRelation` on shared keys so marking propagates. That's
  the [`marking-dashboard.md`](marking-dashboard.md) territory —
  this pattern's single-table constraint doesn't apply.
- **Details on Demand vs details visualisation naming is not
  interchangeable.** The panel is a built-in UI element; the
  visualisation is user-created. Documenting them as
  distinct choices in Section 1.4 avoids the "just add a details
  panel" ambiguity that leads to over-engineered custom
  visualisations.
