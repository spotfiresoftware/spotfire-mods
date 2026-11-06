---
name: heatmap-pattern-discovery
title: Heat Map for Two-Dimensional Pattern Discovery
kind: visualization
version: 1.0.0
brs_triggers:
  - correlation matrix
  - activity heat map
  - which categories co-occur
  - reorder rows and columns by similarity
  - two-dimensional pattern across many entities
  - weekly / hourly schedule occupancy grid
tdd_sections_affected:
  - '1.4'
  - '4'
  - '5'
implements:
  - snippet: visualizations/heatmap--cell-measure-z-and-palette.md
  - snippet: visualizations/heatmap--cell-measure-z-and-palette.md
    anchor: heatmap-dendrograms-and-clustering
  - snippet: action/creating-visualizations.md
related_patterns:
  - actionable-recommendations
  - reference-overlay
industries: []
---
# Pattern: Heat Map for Two-Dimensional Pattern Discovery

## When to use

Apply this pattern when the BRS mentions:

- "Correlation matrix" (columns vs columns, cell = correlation)
- "Activity / occupancy heat map" (row = entity, column = time slot,
  cell = activity level)
- "Which categories co-occur" / "co-expression pattern"
- "Reorder rows / columns by similarity" (clustering-driven layout)
- "Two-dimensional pattern across many entities" (row × column ≥ ~50
  cells where individual bar-per-cell doesn't fit)
- "Weekly / hourly schedule occupancy" (day-of-week × hour-of-day)

The symptom that should make you reach for this pattern: an
attempted cross-table with a numeric measure per cell that
overwhelms the reader with digits, or a scatter-plot / bar-chart
matrix that can't render the row × column density without
crushing the smaller cells.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Records the **row × column shape** — which categorical column is on X, which on Y, which numeric measure fills cells. Records the **normalisation strategy** (per-row / per-column / global; z-score / min-max / percentile) — critical when row or column magnitudes span orders of magnitude. Records **whether clustering re-orders the axes** — if yes, the emergent order is part of the analytical output, not incidental. |
| Section 4 (Agent details) | The card names the pattern the heat map surfaces ("customers in cluster A share a service-use profile", "hours 9–11 on Tue / Thu drive 60 % of failures"). Does NOT try to enumerate the pattern in the card text — the chart IS the enumeration. If clustering ran, the card cites the linkage method (Ward / average / complete) and distance measure (Euclidean / correlation / cosine) so the reader can reproduce the ordering. |
| Section 5 (Action scripts) | The action script creates a `HeatMap` with the X / Y categorical axes and the numeric cell-measure axis. Sets the coloring rule (gradient or thresholded segments — this is the primary readability knob). Optionally applies row / column normalisation. Optionally enables row / column dendrograms via the clustering settings; when enabled, records linkage + distance choices in the script parameters so re-runs produce the same order. |

## API touch-points

- Heat map construction (`Visuals.AddNew<HeatMap>()` + measure-axis + coloring) → [snippets/visualizations.md § HeatMap — cell measure (Z) and palette](../spotfire-api/guides/visualizations/heatmap--cell-measure-z-and-palette.md)
- Row / column dendrograms + linkage / distance choice → [snippets/visualizations.md § HeatMap dendrograms and clustering](../spotfire-api/guides/visualizations/heatmap--cell-measure-z-and-palette.md#heatmap-dendrograms-and-clustering)
- Generic visualisation-add scaffolding → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md)
- Coloring-rule design (gradient vs thresholded, palette choice) → governed by the `coloring-rules` product-feature; add a dedicated snippet section when a mod needs to install a custom threshold palette

## Key considerations

Design-level only.

- **Normalisation is the difference between "readable" and "useless".**
  A heat map without normalisation on data whose row magnitudes vary
  by 10× reduces to "the big rows are dark, the small ones are
  light" — a truism, not a pattern. Per-row normalisation reveals
  per-entity shape; per-column normalisation reveals per-metric
  distribution; global normalisation compares absolute values.
  Pick one and record why in Section 1.4.
- **Clustering re-order is analytical output, not decoration.** If
  clustering is on, the row / column order the user sees IS the
  answer — blocks of similar-coloured cells reveal cohorts. The
  linkage method (Ward for well-separated groups; average for a
  smoother read; single for chain-like structure) and distance
  measure (Euclidean for continuous / normalised data; correlation
  for shape-similarity; cosine for direction-only) are load-bearing
  choices, not defaults.
- **Cell coloring is the primary readability knob.** Gradient
  coloring shows continuous variation (good for correlation
  matrices); segmented / thresholded coloring shows regimes
  (traffic-light thresholds, spec-limit bands). Categorical / discrete
  data forces segmented; continuous data can go either way. Match
  the coloring to what the BRS wants the reader to *do* with the
  chart.
- **Cardinality bounds.** Heat maps stay legible up to roughly
  200 rows × 200 columns (40,000 cells). Above that, either
  aggregate (bin the axis, top-N + others), split into trellis
  panels along a third dimension, or switch to a scatter-plot
  density variant. Record the bound in Section 1.4 so a data-scale
  change flags the redesign trigger.
- **Cross-tables with a coloring rule are a different tool.** When
  the reader needs to *read numbers* per cell, use a cross-table
  visualisation (see the `cross-table` product-feature) with a
  coloring rule on the cell-values axis — the numbers stay, the
  colour adds a heat map-like overlay. Heat maps are for
  pattern-only reading where the numbers themselves aren't needed.
