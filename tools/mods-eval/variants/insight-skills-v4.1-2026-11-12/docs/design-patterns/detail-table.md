---
name: detail-table
title: Detail Table (TablePlot)
---
# Pattern: Detail Table (TablePlot)

## Rules

The key considerations of this pattern; the sections below explain them.

- **The TDD owns the column list, not the code generator.** The whole point of a detail table inside an insight agent is to surface a curated view; if the column list is left to code-gen, the generator will either auto-configure every column on the bound table (noisy) or — historically — render an empty grid. Pin the list in Section 4/5 so a reader can audit what the user will see without reading TypeScript.
- **Display order is a design choice.** The column order in the TDD is the column order on the rendered `TablePlot` (the `Add` call order). Put the identifier first, then the metric the card is about, then context columns — not the source table's column order.
- **"All columns" is a real but rare answer.** If the BRS explicitly asks for raw-data export or a debugging agent, record "show every column on `<table>` (no curated subset)" as the Section 1.4 assumption — that is the only case where falling back to `AutoConfigure()` (per the snippet's fallbacks block) is the right call.
- **Row-count guardrail belongs in Section 5, not in the code.** If the source table can plausibly exceed ~10k rows for the filter the agent will apply, the TDD must specify the `WhereClauseExpression` (or a `MaxRows`-style cap) in the action-script row — do not leave it for the generator to guess. A 200k-row `TablePlot` is unusable inside a card.
- **Marking-linked detail tables piggyback on `marking-dashboard.md`.** If the detail table updates as the user marks rows elsewhere, the marking name, the source visuals, and the `DataRelation` (when tables differ) all belong in the TDD per [`marking-dashboard.md`](marking-dashboard.md) — this pattern only adds the column-list rule on top.

## When to use

Apply this pattern when the BRS mentions:

- "Show the rows behind the insight" / "list the records that …" / "drill into the underlying data"
- A detail pane that lists the offending wells / orders / events / batches a KPI card flagged
- A marking-linked grid that updates as the user selects rows in another chart
- "Export the matching rows" or "let the user inspect the raw data"

The symptom that should make you reach for this pattern: the BRS asks for tabular detail, the TDD's action-script row says "add a `TablePlot`", and the column list is left implicit — at code-gen time the script then either renders an empty grid or dumps every column in the bound table, instead of the focused view the user actually wanted.

## API touch-points

- Explicit `TableColumns.Add(...)` loop driven by the TDD's column list, with `Clear()` first and `getColumnByName(...)` lookups → [snippets/action.md § TablePlot Column Configuration](../spotfire-api/guides/action/tableplot-column-configuration.md)
- Optional `WhereClauseExpression` for row filtering → [snippets/action.md § TablePlot Column Configuration](../spotfire-api/guides/action/tableplot-column-configuration.md)
- Cross-table marking + `DataRelations` when the detail rows live on a different table than the trigger visual → governed by [`marking-dashboard.md`](marking-dashboard.md)
- Card image is `LivePreview()` when the action script's only side effect is showing the table — governed by `insight-card-image.md`
