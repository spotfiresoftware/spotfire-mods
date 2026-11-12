---
name: waterfall-bridge
title: Waterfall Bridge Chart for Contribution Analysis
---
# Pattern: Waterfall Bridge Chart for Contribution Analysis

## Rules

The key considerations of this pattern; the sections below explain them.

Design-level only.

- **Contribution sequence carries meaning.** Ordering
  magnitude-first (largest deltas at the left) draws the eye to
  the biggest movers immediately — right for triage / "what should
  I look at first" framings. Ordering narrative-first (fixed
  reading order — volume → price → mix → fx) is right when the
  business hierarchy dictates the sequence and the reader needs to
  see the categories in a predictable order across runs. Record
  the choice in Section 1.4; do not switch between runs.
- **Subtotal anchors are not optional decoration.** For any bridge
  longer than ~5 categories, midpoint subtotal bars break the
  chart into visually digestible chunks and give the reader
  intermediate reference points. Waterfall bars are floating; the
  reader needs anchors to stay oriented.
- **Sign convention is fixed.** Positive contributions climb,
  negative descend — never the reverse. If the domain convention
  is inverted (e.g., "reduction is good" for cost bridges), invert
  the *coloring* (red for climbing, green for descending) rather
  than the geometry. Bar direction should always match the numeric
  sign so the reader's spatial intuition matches the arithmetic.
- **Compositional vs sequential.** If the BRS is really asking
  "what makes up the total" (composition of a single value), that's
  [`portfolio-composition.md`](portfolio-composition.md) — treemap
  or pie, not waterfall. Waterfall is specifically for
  **sequential** reconciliation between two values across an
  ordered chain of contributions.
- **Bridge chart alternatives.** For a cumulative running-total
  without positive/negative segmentation, prefer a
  [`time-series.md`](time-series.md) line chart with an
  `AllPrevious` OVER expression. Waterfall earns its place
  specifically for the *positive-negative-anchored* narrative.

## When to use

Apply this pattern when the BRS mentions:

- "P & L walk" / "revenue walk" / "cost walk"
- "Variance bridge" / "budget-to-actual bridge"
- "Start-to-end contribution breakdown" — starting value, deltas,
  ending value
- "Reconcile A to B step by step" — which factors drive the gap
- "What changed between period 1 and period 2"
- "Which factors drove the difference"

The symptom that should make you reach for this pattern: an
attempted stacked bar chart or per-factor bar chart that leaves the
reader piecing together additive and subtractive contributions in
their head, or a table of deltas that doesn't reveal the running
total's trajectory.

## API touch-points

- Waterfall construction — subtotal flagging + running-total colouring → [snippets/visualizations.md § Waterfall chart — subtotals and running-total colouring](../spotfire-api/guides/visualizations/waterfall-chart--subtotals-and-running-total-colouring.md)
- Generic visualisation-add scaffolding → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md)
- Contribution ordering / callout → governed by `actionable-recommendations.md` for the "largest delta" callout in the card
