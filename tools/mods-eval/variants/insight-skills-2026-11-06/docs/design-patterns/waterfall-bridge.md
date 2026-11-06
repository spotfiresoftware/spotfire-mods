---
name: waterfall-bridge
title: Waterfall Bridge Chart for Contribution Analysis
kind: visualization
version: 1.0.0
brs_triggers:
  - p and l walk
  - variance bridge
  - start to end contribution breakdown
  - reconcile A to B step by step
  - what changed between period 1 and period 2
  - which factors drove the difference
tdd_sections_affected:
  - '1.4'
  - '4'
  - '5'
implements:
  - snippet: visualizations/waterfall-chart--subtotals-and-running-total-colouring.md
  - snippet: action/creating-visualizations.md
related_patterns:
  - actionable-recommendations
  - portfolio-composition
industries: []
---
# Pattern: Waterfall Bridge Chart for Contribution Analysis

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

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Records the **contribution sequence** — which categorical column defines the X-axis order (factors from left to right), and whether the ordering is **magnitude-based** (largest deltas first, drives the eye) or **narrative-based** (contribution categories in reading order: volume → price → mix → fx). Records **which categories are subtotals / totals** (baseline, midpoint totals, ending total) — those anchor to the axis, unlike floating deltas. |
| Section 4 (Agent details) | The card explains what the bridge reconciles — always frames it as "why did X change from A to B" not "here are the contributions". Names the two anchor values (start, end) and the most impactful positive and negative deltas. When the BRS asks "which factor drove the change", the card cites the largest-magnitude delta explicitly. |
| Section 5 (Action scripts) | The action script creates a `WaterfallChart` with the ordered categorical X and the aggregated Y measure. Flags subtotal / total categories via the Waterfall properties so they render anchored. Colour scheme: positive contributions one colour (typically green), negative another (typically red), subtotals a distinct neutral. |

## API touch-points

- Waterfall construction — subtotal flagging + running-total colouring → [snippets/visualizations.md § Waterfall chart — subtotals and running-total colouring](../spotfire-api/guides/visualizations/waterfall-chart--subtotals-and-running-total-colouring.md)
- Generic visualisation-add scaffolding → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md)
- Contribution ordering / callout → governed by `actionable-recommendations.md` for the "largest delta" callout in the card

## Key considerations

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
