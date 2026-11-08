---
name: reference-overlay
title: Reference Overlay (Line, Curve, Band, Box)
kind: visualization
version: 1.0.0
brs_triggers:
- reference line
- reference curve
- reference band
- reference box
tdd_sections_affected:
- '1.4'
- '10'
- '4'
- '5'
- '8'
implements:
- snippet: visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md
- snippet: visualizations/cross-table-overlays--addcolumnvaluesline.md
- snippet: visualizations/cross-table-overlays-in-a-trellis--set-a-data-relation.md
- snippet: visualizations/cross-table-overlays-in-a-trellis--set-a-data-relation.md
  anchor: pairing-with-whereclauseexpression--show-all-overlay-relevant-data
- snippet: visualizations/reference-layers--layersaddnewreferencelayer.md
related_patterns:
- read-only-analysis
- editable-document-property
- time-series
industries: []
---
# Pattern: Reference Overlay (Line, Curve, Band, Box)

## When to use

Apply this pattern when the BRS asks the chart to carry a *secondary* visual cue that is a **frame of reference** rather than another data series. Four overlay shapes, four BRS-phrase families:

- **Reference line** — single value drawn across the chart. Triggers: "show the spec limit", "compare to target", "regulatory threshold", "control limit", "highlight the average", "mark the goal", "draw the SLA line".
- **Reference curve** — multi-point trajectory the user compares the primary series against. Triggers: "show the forecast", "overlay the golden run", "compare to plan", "show the predicted vs actual", "draw the historical envelope", "show the decline curve", "fit a regression / Holt-Winters / smoother".
- **Reference band** — 1-D range on one axis. Triggers: "highlight the recent N days", "shade the spec window", "mark the maintenance period", "show the in-spec band", "highlight the change-of-process boundary", "shade the alarm zone on Y".
- **Reference box** — 2-D rectangular region on two axes. Triggers: "shade the in-spec rectangle on the scatter plot", "highlight the target operating region", "mark the alarm box on X vs Y", "show the safe operating envelope".

The symptom this pattern prevents: an agent that knows it needs an overlay but reaches for the wrong API — drawing a forecast as a series of vertical lines per timestamp, filtering the chart's data with a `WhereClauseExpression` instead of shading a date band, or omitting the overlay entirely because the snippet for the right shape was never consulted.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | When the overlay's values live in a sibling `DataTable` (forecast curve, golden run, spec table), record that table's presence and key columns as an assumption — same shape as [`read-only-analysis.md`](read-only-analysis.md). When the overlay's value is a user-editable parameter (target, threshold, sigma multiplier), it is also an [`editable-document-property.md`](editable-document-property.md) assumption. Constant thresholds embedded directly in the action script are NOT a Section 1.4 assumption — they are a hardcoded constant declared in Section 10. |
| Section 4 (Agent details) | The insight phase resolves and passes the overlay's endpoints / column references as action-script parameters (per dynamic-resolution — never hardcoded in TypeScript). For a cross-table overlay, the insight phase passes the sibling table reference (or the Shared Data Pipelines name) and the X/Y column names. For an editable-property-driven overlay, the insight phase reads the live property value (not the default constant) and passes it as a scalar. |
| Section 5 (Action scripts) | Every viz that carries an overlay names (a) the overlay shape (line / curve / band / box), (b) the API to reach for (`FittingModels.Add*` vs `Layers.AddNewReferenceLayer()`), and (c) for every cross-table overlay, the explicit `AffectAxisRanges = true` rule. The chart's `Description` (set via `applyVizContext`) MUST name the overlay it advertises — a chart whose description promises "with 30-day forecast" but whose code adds none reads as a half-implemented visualization; a chart that adds an overlay no one asked for reads as visual noise. |
| Section 5 (Action scripts — interactions) | If the chart also has a rolling-window `WhereClauseExpression` and a cross-table overlay, document the interaction in Section 5: the overlay's full extent is filtered by the same where-clause, re-clipping a divergent overlay even after `AffectAxisRanges = true`. Pick one resolution per chart: drop the where-clause (let marking or explicit axis controls scope the view), or replace the rolling-window affordance with an X-axis reference band — which is this pattern's canonical replacement and the reason the band lives alongside the line and curve overloads. |
| Section 5 ("Shared Data Pipelines") | A sibling overlay table consumed by both phases (forecast table referenced in card prose AND in chart overlay; spec table read by KPI tile AND by reference line) is a candidate for the cross-phase pipeline rule per [`read-only-analysis.md`](read-only-analysis.md). Record the table name, the builder utility, and which agents/scripts consume it. |
| Section 8 (Utilities) | No new utility. The `addOrReuse*` / `getOrCreateSupportingTable` helpers for sibling overlay tables belong to [`read-only-analysis.md`](read-only-analysis.md); the reference-overlay calls themselves are direct API calls on `<chart>.FittingModels` or `<chart>.Layers`. |

## API touch-points

- Single-value reference line (constant threshold, aggregate-driven reference) → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md) (`AddHorizontalLine(expr)` / `AddVerticalLine(expr)`; **scalar** — one line for the whole plot; expression is a Spotfire expression *string*, not a JS number — the type-cast caveat lives in the snippet)
- Per-category reference (each bar / entity judged against its **own** threshold — a ranking chart whose classification compares an entity's metric to an entity-level value) → [snippets/visualizations.md § Reference layers — Per-category reference](../spotfire-api/guides/visualizations/reference-layers--layersaddnewreferencelayer.md#per-category-reference--evaluationmodes--category) (`Layers.AddNewReferenceLayer()` with `EvaluationModes = ReferenceValueEvaluationModes.Category`; the line-vs-layer fork table is in [§ Reference elements: line vs layer](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md#reference-elements-line-vs-layer))
- Per-panel statistical fits and parametric curves → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md) (`AddStraightLineFit`, `AddCurve(expr)`, `AddForecastHoltWinters`)
- Multi-point reference curve sourced from a sibling DataTable → [snippets/visualizations.md § Cross-table overlays — `AddColumnValuesLine`](../spotfire-api/guides/visualizations/cross-table-overlays--addcolumnvaluesline.md) (includes the load-bearing `AffectAxisRanges = true` admonition)
- Cross-table overlays inside a trellis (per-panel slicing) → [snippets/visualizations.md § Cross-table overlays in a trellis — set a data relation](../spotfire-api/guides/visualizations/cross-table-overlays-in-a-trellis--set-a-data-relation.md) (`Relations.Add` registration required before chart evaluates)
- `WhereClauseExpression` interaction with the overlay envelope → [snippets/visualizations.md § Pairing with `WhereClauseExpression`](../spotfire-api/guides/visualizations/cross-table-overlays-in-a-trellis--set-a-data-relation.md#pairing-with-whereclauseexpression--show-all-overlay-relevant-data)
- 1-D reference band (X-axis or Y-axis range) → [snippets/visualizations.md § Reference layers — `Layers.AddNewReferenceLayer()`](../spotfire-api/guides/visualizations/reference-layers--layersaddnewreferencelayer.md) (`ReferenceLayer.Band.FillEnabled = true`; `ValueAxis = ReferenceElements.ValueAxis.X` flips orientation from the default Y; endpoints are expressions on `ValueColumn` / `SecondaryValueColumn`)
- 2-D reference box (rectangle on both axes) → [snippets/visualizations.md § Reference layers — `Layers.AddNewReferenceLayer()`](../spotfire-api/guides/visualizations/reference-layers--layersaddnewreferencelayer.md) (same `AddNewReferenceLayer` API; configure `ReferenceLayer.Box.FillEnabled = true` instead of `Band.FillEnabled` and set both axis ranges)
- Description ↔ overlay consistency (the chart's `Description` must back the overlay it promises) → [snippets/visualizations.md § Fitting Models](../spotfire-api/guides/visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md) (the admonition callout at the top of the section)
- W017 lint rule that enforces `AffectAxisRanges = true` on every cross-table overlay → governed by the snippet admonition above; the rule fires automatically against generated TypeScript

Sibling patterns this pattern composes with:

- Cross-phase sourcing of the sibling overlay table → governed by [`read-only-analysis.md`](read-only-analysis.md)
- Editable-parameter-driven overlay values (target, threshold) → governed by [`editable-document-property.md`](editable-document-property.md)
- Time-series-specific forecast/event overlays → see [`time-series.md`](time-series.md) for the BRS triggers and Section 4 / Section 5 / Shared Data Pipelines rows that apply when the chart is a `LineChart` over a date axis

## Key considerations

- **Pick the overlay shape from the BRS phrasing, not from the API.** A single number (spec limit, target, regulatory threshold) is a *line*. A trajectory the user wants to compare against (forecast, golden run, fitted trend) is a *curve*. A range on one axis (date window, in-spec interval, maintenance period) is a *band*. A 2-D region on two axes (operating envelope on a scatter, alarm rectangle on X vs Y) is a *box*. Mixing the shapes — drawing a forecast curve as a series of vertical lines per timestamp, or shading a date window as a sequence of reference lines per day — reads at runtime as "the agent didn't know which API to reach for" and clutters the chart with noise the user has to mentally filter.
- **A reference that varies per category is a *layer*, not a fitting-model line.** When Section 5 specifies a reference on a chart whose category axis is the entity and whose classification compares each entity to its own threshold, the reference must be `Layers.AddNewReferenceLayer()` with `EvaluationModes = Category`; `FittingModels.AddHorizontalLine` is scalar and a single line at a portfolio-wide value crossing per-entity bars explains nothing ("the reference line is way off since it is a single value for the whole deal"). State the evaluation mode (per category / per colour / per panel / over all data) in the viz spec, next to the overlay shape. The obvious workaround — a second aliased measure on the value axis — costs the chart its classification colouring, because a multi-measure axis needs `Axis.Default.Names` on a free axis.
- **Cross-table overlays default to silent clipping.** `ColumnValuesLine.AffectAxisRanges` and the sibling overloads `AddHorizontalLine(otherTable, …)` / `AddVerticalLine(otherTable, …)` default to `false`, which means Spotfire computes the chart's autoscaled axis range from the *primary* series only and the overlay is silently clipped off-screen when it diverges from the primary data. The bigger the actual-vs-overlay gap (the very condition the chart exists to surface), the more reliably the overlay vanishes from view. Section 5 must state `AffectAxisRanges = true` explicitly for every cross-table overlay; the W017 lint rule catches regressions automatically but cannot recover an unstated TDD decision.
- **A rolling-window `WhereClauseExpression` and a cross-table overlay are coupled through the axis envelope.** Setting `AffectAxisRanges = true` only widens the axis by the overlay points that *survive* the where-clause filter; a recent-N-days where-clause re-collapses the envelope and re-clips divergent overlays. The TDD must either drop the where-clause (let marking or explicit axis controls scope the view) or replace the rolling-window affordance with an X-axis reference band — which is this pattern's canonical replacement and the reason the band lives alongside the line and curve overloads. Documenting both the trigger and the resolution in Section 5 is what prevents the implementation skill from re-introducing the bug under "just add a where-clause to limit the view".
- **Bands default to Y-axis orientation; date-window bands need the X flip.** A `ReferenceLayer.Band` without `ValueAxis = ReferenceElements.ValueAxis.X` renders as a horizontal stripe across the Y axis (the default), which is the wrong shape for a date window or any X-axis range. The TDD does not need to specify the flip itself — that's an API detail the snippet owns — but it MUST state the band's orientation (X vs Y), the column the endpoints reference, and whether the band should slice per trellis panel (which requires the same `Relations.Add` registration as cross-table overlays).
- **Bands and boxes belong *behind* the data, not on top.** The defaults render the layer as a foreground patch that occludes data points; the canonical setup is `IsBackground = true` with `Transparency` around 0.8 so the layer reads as a subtle backdrop. Section 5 should describe the layer as "background highlight" rather than just "highlight", so the implementation skill picks the right rendering — otherwise the layer competes visually with the very data it is supposed to frame.
- **Description ↔ overlay consistency is not optional.** A chart whose `Description` names "with 30-day forecast" / "vs spec limit" / "highlighting the recent week" but whose action script adds no matching overlay reads at runtime as a half-implemented visualization; a chart that adds an overlay no one asked for reads as visual noise. Section 5 must list the overlay (or its explicit absence) per viz, and the `Description` string for that viz must back the promise — the snippet admonition cross-links the two so the implementation skill cannot edit one without re-checking the other.
- **Line vs band vs filter is a *design* call about what the user is being asked to interpret.** A reference *line* says "this is the threshold; the data is either above or below". A reference *band* says "this is the region of interest; the data is either inside or outside". A `WhereClauseExpression` says "this is the only data worth showing — everything else is hidden". The three are not interchangeable: a line answers a comparison question, a band answers a containment question, a filter answers neither (it pre-decides what the user is allowed to see). When the BRS asks the user to *judge* something against a reference, the answer is a line or a band — not a filter.
