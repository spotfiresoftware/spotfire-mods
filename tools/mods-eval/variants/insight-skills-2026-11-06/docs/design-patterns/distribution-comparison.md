---
name: distribution-comparison
title: Distribution Comparison Across Groups
kind: visualization
version: 1.0.0
brs_triggers:
  - compare the distribution of X across groups
  - show quartiles / percentiles / spread by category
  - detect outliers by group
  - is the distribution shape different across cohorts
  - does the distribution have long tails or multiple modes
tdd_sections_affected:
  - '1.4'
  - '4'
  - '5'
implements:
  - snippet: action/creating-visualizations.md
related_patterns:
  - histogram
  - actionable-recommendations
industries: []
---
# Pattern: Distribution Comparison Across Groups

## When to use

Apply this pattern when the BRS mentions:

- "Compare the distribution of X across categories" — one distribution
  per category, side by side
- "Quartile analysis" / "IQR" / "spread by group"
- "Detect outliers by category" (not "detect outliers" — a scatter
  plot handles that when the split is missing)
- "Is the shape different across cohorts" / "does one group have a
  long tail"
- "Non-parametric comparison" / "test if these groups are the same"

The symptom that should make you reach for this pattern: an
attempted bar-chart-with-Avg summary or a stacked histogram that
collapses information the BRS explicitly asked for — the reader
can't tell if two groups have the same mean-but-different-spread,
or if one group has a bimodal shape.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Records **which distribution features matter** — quartiles only (box plot), full shape (violin), discrete counts (distribution histogram overlay), or all three. Also records **outlier definition** — 1.5×IQR default, custom percentile bounds, or "no outliers, show every point". |
| Section 4 (Agent details) | When the distribution comparison is the insight itself (rather than context), the agent's card names the specific comparison the box plot answers ("Q3 of group A exceeds Q1 of group B" / "group C is bimodal"). Cohort splits and reference points (target line, spec limits) are pre-computed and passed to the action script. |
| Section 5 (Action scripts) | The action script creates a `BoxPlot` (not a bar chart, not a histogram) with the categorical grouping on X, the numeric measure on Y, and per-box statistics configured under Statistical measures. Chooses box vs violin vs distribution-histogram-overlay per the assumption row. Adds comparison circles when the BRS explicitly asks "are these statistically distinct". |

## API touch-points

- Box plot creation (`Visuals.AddNew<BoxPlot>()` + per-box statistic configuration) → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md)
- Adding a violin overlay (kernel-density curve) — no dedicated snippet yet; add one when scripting a violin plot for the first time. Meanwhile the box-plot construction snippet covers the base case.
- Number formatting on the Y axis → governed by [`visualization-number-formatting.md`](visualization-number-formatting.md)

## Key considerations

Design-level only.

- **Box vs violin vs distribution-histogram.** Box plots show
  quartiles crisply and are the default for numeric distribution
  comparison. Violin overlays add shape (bimodality, skew, kurtosis)
  at the cost of interpretability — use when the BRS mentions
  "shape", "modality", or "distribution beyond quartiles". The
  distribution-histogram overlay is better than violin for discrete
  data (integer counts, quantised measurements) where a smoothed
  kernel-density curve misrepresents the true distribution.
- **Category cardinality matters.** Above ~30 boxes, individual
  distributions blur together. If the BRS's grouping column has
  high cardinality, propose grouping (top-N + "others" bucket) or
  splitting into trellis panels along a second dimension.
- **Comparison circles are a real answer, not decoration.** When
  the BRS asks "are these boxes statistically distinct?", enable
  Tukey-style comparison circles — they give a per-pair
  overlap read that quartile alignment alone can't. If the BRS
  doesn't ask, don't enable them — they add visual noise.
- **Reference points integrate with the box plot's stats panel.**
  Target lines, spec limits, corporate averages should be added
  through the Reference points setting on the Statistical measures
  panel — not as separate reference-curve overlays. The reference-
  overlay pattern applies when the reference is a curve or spec
  band; distribution-comparison uses scalar reference *points* per
  box.
