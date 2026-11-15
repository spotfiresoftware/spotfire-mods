---
name: dual-axis-comparison
title: Dual-Axis Comparison (Combination Chart)
---
# Pattern: Dual-Axis Comparison (Combination Chart)

## Rules

The key considerations of this pattern; the sections below explain them.

Design-level only.

- **Bars for absolutes, line for rates.** The convention every
  reader recognises: bars carry counts / sums / revenue (things you
  can stack), lines carry averages / rates / percentages / targets
  (things that don't add). Reversing the convention (line for a
  count, bars for a percentage) works technically but reads
  as noise. Record the reason in Section 1.4 if you reverse it.
- **Secondary Y axis is the whole point.** If both measures share a
  scale, a plain bar chart with comma-joined Y expressions works
  fine — no need for a combination chart. The combination chart
  earns its place specifically when the secondary Y axis lets the
  smaller-magnitude series stay legible. If Section 1.4 says
  "secondary Y axis: no", the pattern doesn't apply — use plain
  bar chart or line chart.
- **Two series is a chart; three is a mistake.** Combination charts
  scale poorly beyond two series (or two per axis). If the BRS
  wants a third series, either it belongs on the primary Y with the
  bars (add as another bar or line on the primary scale), or the
  design needs a KPI panel — see [`kpi-card.md`](kpi-card.md) for
  the "mixed units, independent scales per tile" alternative.
- **Time-axis combinations belong in time-series first.** A
  time-series line chart with a target-line overlay is often the
  right choice before reaching for a combination chart. See
  [`time-series.md`](time-series.md) — combination charts add value
  when the second measure is a per-period bar (e.g., volume by
  month with a rolling-average line), not when it's a constant
  reference.

## When to use

Apply this pattern when the BRS mentions:

- "Volume and rate on the same chart" (bars for count, line for rate)
- "Actual with a target / forecast line" where the target is a series
  (not a single constant reference line)
- "Count and percentage together"
- "Two measures that live on incompatible scales"
- "Amount with a smoothed trend line" (raw bars + moving average)

The symptom that should make you reach for this pattern: a plain
`BarChart` with two comma-joined Y-axis measures forces both onto a
single shared Y scale, so any measure whose magnitude differs by
more than ~10× crushes the smaller series into invisibility.

## API touch-points

- Combination chart construction with per-series type → [snippets/action.md § CombinationChart (Line + Bar)](../spotfire-api/guides/action/combinationchart-line--bar.md)
- Generic visualisation-add scaffolding → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md)
- Number formatting per axis (currency on bars, percentage on line) → governed by [`visualization-number-formatting.md`](visualization-number-formatting.md)
- When the "target line" is a constant reference rather than a data-driven series → use a reference line via [`reference-overlay.md`](reference-overlay.md) on a plain bar chart instead
