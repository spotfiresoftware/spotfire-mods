---
name: visualization-number-formatting
title: Visualization Number Formatting
kind: architecture
version: 1.0.0
tdd_sections_affected:
- '1.4'
- '5'
- '8'
implements:
- snippet: visualizations/number-formatting-on-visualizations.md
- snippet: visualizations/kpi-chart--headline-tiles-with-independent-scales.md
related_patterns:
- read-only-analysis
- derived-display-table
- kpi-card
industries: []
---
# Pattern: Visualization Number Formatting

## When to use

Apply this pattern to every TDD that emits at least one chart whose Y axis (or sector size, or color/size axis on a map) is a numeric measure that benefits from explicit formatting — counts (whole numbers, no decimals), continuous measures (thousands separator, fixed decimals), or fractional metrics rendered as percentages. In practice: every TDD with a `KpiChart`, `BarChart`, `LineChart`, `ScatterPlot`, `CombinationChart`, or `MapChart` color/size axis.

The symptom that should make you reach for this pattern: a chart of agent-derived counts renders as `12.00` instead of `12`, a flow rate renders as `123456` instead of `123,456`, a fraction column renders as `0.15` instead of `15 %`, or a `KpiChart` tile ignores `DecimalDigits = 0` because the headline value follows the bound column's `Properties.Formatter` rather than `KpiYAxis.Formatting`. All four are different surface manifestations of the same omission: the TDD never decided where formatting lives, so the implementation skill picked at random — typically wrong.

Skip only when every numeric value displayed is already in the form the user expects from Spotfire's `Auto` formatter (rare in production); default to applying this pattern.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | The agent never mutates the user's source-table column formatters. Column-level formatting is applied only to tables produced by the agent (supporting tables, snapshot tables). User tables are formatted only via axis-level settings on individual visualizations. Without this assumption the user has no contract guaranteeing the agent won't reformat their data. |
| Section 5 (Action scripts) — per visualization | Each action-script row that adds a chart records which of the three formatting strategies the script applies (`column-level (agent table)`, `axis-level (user table)`, `axis-level (mixed expression)`). The strategy is selected by the bound DataTable's owner and the axis-expression shape, not by the visualization type. |
| Section 5 ("Shared Data Pipelines") | When the supporting table from [`read-only-analysis.md`](read-only-analysis.md) carries any numeric column that downstream visualizations display, the row lists the column-level format spec (`decimalDigits`, `useGrouping`, `percentage` flag) alongside the column name. The action-script wrapper that materialises the supporting table (`addOrReuseXxxTable`) is then responsible for applying those formats once via `setColumnNumberFormat`. |
| Section 8 (Utilities) | When the same column-level format spec applies across multiple action scripts (typical for shared supporting tables), the `addOrReuseXxxTable` utility owns the format application — `formatXxxTableColumns(table)` is a private helper inside the utility, not duplicated across scripts. The utility's JSDoc lists the columns it formats. |

## Lookup table — three cases, three calls

| Bound table & axis-expression shape | Formatting strategy | Where it lives |
|---|---|---|
| Agent-produced table, single-column expression (`[col]` or `Sum([col])`) | **Column-level.** `setColumnNumberFormat(table, columnName, opts)`. | At the table-production helper (`addOrReuseXxxTable`, `Tables.Add(name, dataFlow)`, `addPersistentDataFunction` wrapper). Applied once on creation; every chart bound to the table inherits the format. |
| User-supplied table, single-column expression | **Axis-level.** `applyNumberFormat(viz.YAxis.Scale.Formatting, ...)` (or `applyPercentageFormat` / `applyIntegerFormat`). | On the chart that needs it, after the axis expression is set. The agent must not mutate user-supplied column formatters. |
| Mixed expression — spans multiple tables (relation), computes a derived value, or uses `<[Axis.Default.Names]>` multi-measure | **Axis-level.** Same call as the user-table case. Column-level is not an option (the result has no source column whose `Formatter` could be inherited). | On the chart that needs it. Applies regardless of how many of the underlying columns the agent owns. |

KPI tiles always require the column-level path on the bound snapshot table — the headline value follows the column `Formatter`, NOT `KpiYAxis.Formatting` (which only governs the hidden sparkline). The snapshot table itself is agent-derived (built via a `DataFlowBuilder` rooted on whatever source it reduces, then materialised via `Tables.Add(name, dataFlow)`), so column-level is allowed even when the underlying source is a user table.

## API touch-points

- `setColumnNumberFormat(table, columnName, { decimalDigits, useGrouping, percentage })` — the column-level helper. Use at the table-production site for agent-owned tables. → [snippets/visualizations.md § Number formatting on visualizations](../spotfire-api/guides/visualizations/number-formatting-on-visualizations.md)
- `applyNumberFormat(formatting, decimalDigits)` / `applyPercentageFormat(formatting, decimalDigits)` / `applyIntegerFormat(formatting)` — the axis-level helpers. Use on user-table charts and on mixed-expression charts. → [snippets/visualizations.md § Number formatting on visualizations](../spotfire-api/guides/visualizations/number-formatting-on-visualizations.md)
- The underlying API gotchas (`new NumberFormatter()` throws; `IDataFormatter.Clone` unavailable; `DecimalDigits` requires `DecimalDigitsMode.Specific`; `Scale.Formatting` slots are null on a new chart and must be assigned a formatter of their own data type) — runtime constraints, not design decisions. → [snippets/visualizations.md § Number formatting on visualizations](../spotfire-api/guides/visualizations/number-formatting-on-visualizations.md)
- The KPI-headline-vs-sparkline distinction (column `Formatter` controls headline; `KpiYAxis.Formatting` controls hidden sparkline). → [snippets/visualizations.md § KPI Chart — headline tiles with independent scales](../spotfire-api/guides/visualizations/kpi-chart--headline-tiles-with-independent-scales.md)
- Composes with the supporting-table pipeline owned by [`read-only-analysis.md`](read-only-analysis.md) (column-level formats are recorded next to the column name in Section 5's "Shared Data Pipelines" table and applied by the `addOrReuseXxxTable` utility on materialisation).
- Composes with the agent-derived display table pattern in [`derived-display-table.md`](derived-display-table.md) (the Pivot's `TransferColumns` produce typed numeric columns whose formatters can — and should — be set immediately after `Tables.Add(name, dfb.Build())` returns).
- Composes with [`kpi-card.md`](kpi-card.md) (the headline-vs-sparkline gotcha lands here, not in the KPI pattern itself).

## Key considerations

- **Ownership is the load-bearing axis, not data type.** A `Real` column on an agent-produced table and the same column on a user-supplied table call for *different* formatting strategies, even if their displayed values would be identical. The TDD must record which side of the boundary each chart binds to before deciding the call shape — getting this wrong is the difference between formatting that survives every re-click of the card and formatting that silently no-ops on a freshly-built chart.
- **Apply once at the production site, not per chart.** When the agent produces a table consumed by N visualizations, formatting at the `addOrReuseXxxTable` helper means N − 1 fewer places where formatting can drift or be forgotten on a future chart addition. The cost is a small `formatXxxTableColumns(table)` helper inside the utility; the payoff is centralisation and the guarantee that any later chart bound to the same column inherits the format automatically.
- **User table formats are sacred.** Even when the agent could trivially mutate a user column's `Formatter`, it must not — the user's display preferences are part of the document's user-controlled state. Section 1.4's "source-table formatting preserved" assumption is what makes the agent's behaviour predictable across re-runs and across environments where the user has already configured their own formats.
- **Mixed expressions force axis-level regardless of ownership.** A bar chart whose Y is `Sum([agent_col]) - Avg([user_col])` has no source-column formatter to inherit — the axis-level helper is the only correct knob. This case is easy to miss when the chart is added later as a "small enhancement" and the agent author defaults to the column-level pattern from earlier in the agent. The lookup table's third row exists specifically to catch this fall-through.
- **Axis-level helpers assign new formatters.** On a new chart the four numeric formatter slots (`Integer`, `LongInteger`, `Real`, `SingleReal`) are null, which means "use the column's format", so changing the formatters in them does nothing. The helpers create one formatter per slot from the slot's own data type and assign it; a formatter of another data type in a slot fails a debug assertion in Spotfire. Call them after the axis expression is set. Column-level formatting stays the default for agent-owned tables because every chart bound to the column inherits it.
- **Composes with [`read-only-analysis.md`](read-only-analysis.md).** When the supporting table comes from the cross-phase pattern, the column-format spec is recorded in Section 5's "Shared Data Pipelines" table next to the column name, and the `addOrReuseXxxTable` helper applies it on materialisation. The two patterns share an `addOrReuseXxxTable` extension point — [`read-only-analysis.md`](read-only-analysis.md) owns the table's content; this pattern owns the column-format application that immediately follows. The format application is a one-line addition inside the existing helper, never a separate pass over the table.
- **Composes with `derived-display-table.md`.** A display table derived from an existing source via `DataFlowBuilder` + Pivot is *agent-owned* (it was created by the action script via `Tables.Add(...)`). The Pivot's `TransferColumns` produce typed numeric columns whose formatters can — and should — be set immediately after `Tables.Add(name, dfb.Build())` returns, in the same action script that materialises the table.
- **Composes with `kpi-card.md`.** The headline-vs-sparkline gotcha (KPI tile values follow the column `Formatter`, not `KpiYAxis.Formatting`) lands here rather than inside the KPI pattern itself, because it is one specialisation of the broader column-vs-axis ownership rule. A TDD author writing a KPI card naturally lands on this pattern when picking digit counts, via the cross-link in `kpi-card.md`'s "Key considerations".
