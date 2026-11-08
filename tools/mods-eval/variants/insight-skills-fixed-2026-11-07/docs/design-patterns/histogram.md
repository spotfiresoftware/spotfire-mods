---
name: histogram
title: Bar Chart as Histogram
kind: visualization
version: 1.0.0
brs_triggers:
- show the distribution of [column]
- distribution analysis, frequency distribution, or histograms
- binned data visualization
- how many [rows] fall in each [range]
tdd_sections_affected:
- '1.4'
- '4'
- '5'
- '8'
implements:
- snippet: visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md
- snippet: action/categorical-vs-continuous-axes--choose-the-right-wrapping.md
- snippet: action/autoconfigure-call-ordering-after-data-table-reference.md
industries: []
---
# Pattern: Bar Chart as Histogram

## When to use

Apply this pattern when the BRS mentions:

- "Show the distribution of [column]"
- Distribution analysis, frequency distribution, or histograms
- Binned data visualization
- "How many [rows] fall in each [range]"

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | The **binning strategy** is a design assumption — equal-width (`BinByEvenDistribution`) vs equal-count (`BinByEvenIntervals`) vs custom breakpoints (`BinBySpecificLimits`) — and the **bin count**. Both should be recorded as assumptions unless the BRS pins them. |
| Section 4 (Agent details) | The agent reports against a single numeric column. If multiple distributions should be compared, the insight description must state which grouping column will color-overlay the bars. |
| Section 5 (Action script) | The action script creates a `BarChart` (not a "Histogram" — no such visual type) with a binned categorical X axis and `Count()` Y axis. Parameters: resolved numeric column name, optional grouping column, bin count. |
| Section 8 (Utilities) | No new utility — uses the standard `addOrFindPage` + `applyVizContext` + `categoricalAxis` helpers. |

## API touch-points

- `BarChart` creation, `BarWidth = 1.0` for the seamless-bar appearance → [snippets/visualizations.md § Binning Functions](../spotfire-api/guides/visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md)
- Binning expressions (`BinByEvenDistribution`, `BinByDateTime`, `BinBySpecificLimits`) → [snippets/visualizations.md § Binning Functions](../spotfire-api/guides/visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md)
- `categoricalAxis()` helper for the binned X axis and color overlay → [snippets/action.md § Categorical vs continuous axes](../spotfire-api/guides/action/categorical-vs-continuous-axes--choose-the-right-wrapping.md)
- `AutoConfigure()` ordering (after `Data.DataTableReference`, before explicit axes) → [snippets/action.md § AutoConfigure call ordering](../spotfire-api/guides/action/autoconfigure-call-ordering-after-data-table-reference.md)

## Key considerations

- **Histogram ≠ visual type.** A histogram is structurally a `BarChart`; the pattern is therefore "use a `BarChart` with a binned axis", not "use a new chart type". Section 4's chart-type column should say `BarChart (histogram configuration)` so a reader does not look for a non-existent class.
- **Binning strategy is a user-visible choice.** `BinByEvenDistribution` (equal width) is the textbook histogram shape; `BinByEvenIntervals` (equal count / quantiles) reveals tail density better. The BRS rarely specifies which — pick one, record it as an assumption, and make the bin count an action-script parameter so the user can re-invoke with a different value.
- **Color overlay vs trellis for grouped distributions.** When the BRS asks to compare distributions across a categorical column, prefer `ColorAxis.Expression` on a single chart over trellising — overlapping shapes are easier to compare than side-by-side panels for distributions. Trellis only when the cardinality is ≤ ~6.
- **Don't bin on the chart for irregular timestamps.** For temporal distributions on sparse / irregular timestamps, pre-bin in a calculated column (see snippets/dataflow.md) so the chart receives a uniform grid; otherwise `BinByDateTime` produces empty bins that exaggerate the gaps.
