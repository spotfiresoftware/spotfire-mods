---
name: kpi-card
title: KPI Summary Insight Card
---

# Pattern: KPI Summary Insight Card

## Rules

The key considerations of this pattern; the sections below explain them.

- **One card per severity bucket that fires, never a single card with embedded severity text.** Spotfire's UI ranks cards — split cards give the user the most-severe finding first. The TDD should list one card row per bucket in Section 4, not one row with "if critical else warning else info" branching.
- **Always expose an action, even on pure status cards.** Users expect every card to be clickable. A marking drill-down is the standard fallback when no analytical action makes sense.
- **Pre-compute everything in the insight phase.** Counts, totals, and thresholds must be values the insight phase already holds — never embed computation in the description string at recommendation time.
- **Resolved column names must flow through the script invocation.** When the metric depends on user-resolved columns, pass the resolved names to the drill-down script as parameters — see `../../_shared/dynamic-resolution.md`. The insight phase is the only place these names are known.
- **Zero-count cards are noise.** Avoid emitting a card when the count is zero — the card itself is the signal that the condition fired. If the agent must always emit *something* (e.g., to confirm it ran), use the bootstrap-recommendation pattern instead — see `bootstrap-recommendation.md`.
- **Card title and summary are LLM-produced for the recommendation pane, not the action.** When the drill-down action creates or surfaces visualizations, those visuals get their **own** `Title` / `Description` distinct from the card text — see snippets/action.md § Visualization Title and Description.
- **If the drill-down opens a visualization that displays the headline numbers** (a bar chart of the counts, a donut of the bucket shares, a sparkline of the totals) rather than marking the underlying rows, the action script must **not** receive those numbers as scalar `ActionModScriptArgumentLiteral` parameters and rebuild the chart's table from them — that produces a String-typed display table with no lineage and breaks every numeric axis expression. Source the chart's table from the same per-row DataTable the insight phase already reduced, via a fresh `DataFlowBuilder` rooted on it. See [`derived-display-table.md`](derived-display-table.md).
- **When the headline metrics have mixed units (counts vs. rates vs. percentages vs. currency), use a `KpiChart`, not a `BarChart`.** A `BarChart` with `<[Axis.Default.Names]>` on X and a comma-aliased multi-measure Y expression forces every measure onto one shared Y scale, so a single large-magnitude metric (e.g., a flow rate in the thousands alongside well counts in the single digits) crushes the other bars to near-zero slivers. `KpiChart` gives each tile its own scale by construction — see [snippets/visualizations.md § KPI Chart](../spotfire-api/guides/visualizations/kpi-chart--headline-tiles-with-independent-scales.md) for the construction recipe. The corollary: when the card uses a `CustomIcon(svg)` thumbnail that visually previews a KPI tile grid, the drill-down visualization must be that KPI tile grid — a `BarChart` with a single distorted bar reads as a bug to the user accepting the card.
- **KPI tile headline values follow the bound column's `Formatter`, not `KpiYAxis.Formatting`.** See [`visualization-number-formatting.md`](visualization-number-formatting.md) for the full formatting policy (column-level for agent-owned snapshot tables, axis-level for charts bound to user tables, axis-level for mixed expressions). Mutating `KpiYAxis.Formatting…DecimalDigits` on the inner `KpiVisualization` has no effect on the headline number — it controls only the (hidden, by default) sparkline scale.
- **When the KPI tile expression references a user-editable parameter** (commodity price, exchange rate, target threshold) that the BRS expects the engineer to re-edit at runtime, expose the parameter as an editable document property and surface its value to BOTH the tile expression AND the insight-phase headline / preview thumbnail via a registry-probe reader helper. See [`editable-document-property.md`](editable-document-property.md).
- **When the BRS describes an expert practitioner triaging a portfolio** (production engineer, ops manager, reliability engineer, supply-chain analyst), the headline KPI panel must include a "What changed this week" tile pair (`newly_flagged_Nd` + `recovered_Nd`) immediately after the headline outcome tile. These are the first tiles the engineer reads at morning standup — the W-o-W diff answers *"is today different?"* before any of the work-queue counts answer *"how much work?"*. The headline outcome tile itself leads with the absolute-impact figure (`$/day at risk`, `lost barrels`, `customers at risk`) not the relative-deviation count, for the same priming reason. See `actionable-recommendations.md`.

## When to use

Apply this pattern when the BRS mentions:

- Summary number, headline metric, KPI, "at-a-glance" value
- "Show the user that X of Y items are in state Z"
- Pre-recommendation status cards (a card that *reports* a condition without offering a non-trivial action — typically with a "View details" drill-down)
- Multiple thresholds with severity-coded outcomes (e.g., green / yellow / red)

## API touch-points

- `ActionModInsight` construction (title ≤5 words, description ≤20 words) and `context.ReportResult(title, summary, insights)` → snippets/insights.md § ActionModInsight Structure
- Image choice (`ActionIcon`, `CustomIcon`, etc.) — governed by the three-condition checklist → snippets/insights.md § Decision Guide and the design pattern in `insight-card-image.md`
- Drill-down action: marking a row selection via `document.Data.Markings.TryGetValue` + `marking.SetSelection(rowSelection, dataTable)` → [snippets/action.md § Idempotent Recommendation-Phase Helpers](../spotfire-api/guides/action/idempotent-recommendation-phase-helpers.md)
- Per-severity multi-card emission via `List<ActionModInsight>` → snippets/insights.md § Dynamic Insight Generation
- Mixed-unit headline KPI tiles (counts + rates + percentages on one card) — use the `addKpiChart(page, table, tiles[, options])` helper, not a `BarChart` with a comma-aliased multi-measure Y → [snippets/visualizations.md § KPI Chart](../spotfire-api/guides/visualizations/kpi-chart--headline-tiles-with-independent-scales.md)
