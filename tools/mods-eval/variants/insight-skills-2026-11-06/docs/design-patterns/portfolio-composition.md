---
name: portfolio-composition
title: Portfolio Composition (Treemap / Pie / Stacked-Bar Choice)
kind: visualization
version: 1.0.0
brs_triggers:
  - show the composition of the portfolio
  - market share by segment
  - which N items cover 80 percent of the total
  - revenue breakdown by category
  - share of total by group
  - proportion of the whole
tdd_sections_affected:
  - '1.4'
  - '4'
  - '5'
implements:
  - snippet: action/creating-visualizations.md
related_patterns:
  - kpi-card
  - actionable-recommendations
industries: []
---
# Pattern: Portfolio Composition (Treemap / Pie / Stacked-Bar Choice)

## When to use

Apply this pattern when the BRS mentions:

- "Portfolio composition" / "how is the total split"
- "Market share by segment / product / region"
- "Which N items cover 80 % of the total" (Pareto composition)
- "Revenue / spend / count breakdown by category"
- "Share of total by group"
- "Proportion of the whole" (single-total decomposition)

The symptom that should make you reach for this pattern: the mod
defaults to a pie chart on any composition BRS regardless of
cardinality, or a bar chart when the reader really needs to see the
share-of-whole rather than the ranking.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Records the **category cardinality** and the **composition-vs-ranking** framing. Cardinality drives the chart choice (pie ≤ ~6, treemap 6–200, bar-with-count when ranking matters more than shares). Records whether composition is **hierarchical** (Region > Country > City) — hierarchy forces treemap. |
| Section 4 (Agent details) | The card names the composition axis (which categorical column produces the wedges / rectangles / segments) AND the size axis (which measure drives the areas). When Pareto matters (top-N covers 80 %), the card cites the specific N and the cumulative-percent threshold. |
| Section 5 (Action scripts) | The action script picks one of: **treemap** (hierarchical or ≥6 categories, area is dominant), **pie chart** (≤6 categories, single-level, share-of-whole is the message), or **100 %-stacked bar chart** (composition of one category compared *across* a second dimension — the composition-comparison case). |

## API touch-points

- Chart-creation scaffolding (applies to treemap, pie, or bar) → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md)
- When composition is over time (composition trend) → use 100 %-stacked bar or stacked area via [`time-series.md`](time-series.md)
- Coloring the composition segments → governed by the coloring rule the analysis already uses on the categorical column; see the `coloring-rules` feature

## Key considerations

Design-level only.

- **Pie chart is legitimate ≤ 6 categories.** The manual and
  visualisation-perception literature converge: angle judgement
  breaks down beyond roughly 6 wedges. If the BRS asks for a pie
  and the cardinality is ≤ 6, use it — don't argue with the
  designer. If cardinality is > 6 and the BRS explicitly says
  "pie", surface the tradeoff in Section 1.4 and propose a treemap
  or sorted bar chart with a note that the user can override.
- **Treemap is the default above 6 categories.** Area is easier to
  judge than angle at scale, and treemaps handle hierarchical
  composition (Region > Country > City) natively. The largest
  rectangles dominate — matches the Pareto-style "which N drive
  the total" framing directly.
- **100 %-stacked bar is a comparison chart, not a composition
  chart.** Use it when composition of one dimension is being
  compared *across* a second dimension (product mix by region,
  channel mix by month). If there's only one dimension to compose,
  pie or treemap wins.
- **Pareto callout belongs in the card text, not the chart.**
  Treemaps and pies don't naturally show "these N cover 80 %" —
  the reader has to eyeball. When Pareto is the point, put the
  N and the cumulative % in the card headline
  (per `actionable-recommendations.md`)
  and use the chart as evidence.
- **Composition trend over time is a different chart.** For
  "how did the mix change over time", use a 100 %-stacked area or
  100 %-stacked bar with a time X-axis — that's a
  [`time-series.md`](time-series.md) variant, not this pattern.
