---
name: distribution-comparison
title: Distribution Comparison Across Groups
---
# Pattern: Distribution Comparison Across Groups

## Rules

The key considerations of this pattern; the sections below explain them.

Design-level only.

- **Box vs violin vs distribution-histogram.** Box plots show
  quartiles crisply and are the default for numeric distribution
  comparison. Violin overlays add shape (bimodality, skew, kurtosis)
  at the cost of interpretability — use when the request mentions
  "shape", "modality", or "distribution beyond quartiles". The
  distribution-histogram overlay is better than violin for discrete
  data (integer counts, quantised measurements) where a smoothed
  kernel-density curve misrepresents the true distribution.
- **Category cardinality matters.** Above ~30 boxes, individual
  distributions blur together. If the grouping column has
  high cardinality, propose grouping (top-N + "others" bucket) or
  splitting into trellis panels along a second dimension.
- **Comparison circles are a real answer, not decoration.** When
  the user asks "are these boxes statistically distinct?", enable
  Tukey-style comparison circles — they give a per-pair
  overlap read that quartile alignment alone can't. If the user
  doesn't ask, don't enable them — they add visual noise.
- **Reference points integrate with the box plot's stats panel.**
  Target lines, spec limits, corporate averages should be added
  through the Reference points setting on the Statistical measures
  panel — not as separate reference-curve overlays. The reference-
  overlay pattern applies when the reference is a curve or spec
  band; distribution-comparison uses scalar reference *points* per
  box.

## When to use

Apply this pattern when the request mentions:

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
collapses information the user explicitly asked for — the reader
can't tell if two groups have the same mean-but-different-spread,
or if one group has a bimodal shape.

## API touch-points

- Box plot creation (`Visuals.AddNew<BoxPlot>()` + per-box statistic configuration) → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md)
- Adding a violin overlay (kernel-density curve) — no dedicated snippet yet; add one when scripting a violin plot for the first time. Meanwhile the box-plot construction snippet covers the base case.
- Number formatting on the Y axis → governed by [`visualization-number-formatting.md`](visualization-number-formatting.md)
