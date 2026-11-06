---
name: "visualizations/tableplot-per-column-coloring--categorical-and-numeric-gradient-rules"
title: "TablePlot per-column coloring — categorical and numeric (gradient) rules"
version: "1.0.0"
---

## TablePlot per-column coloring — categorical and numeric (gradient) rules

`TablePlot` exposes `Colorings: ColoringCollection` like every other chart, but the addressing is **per column**, not plot-wide. Each visible column can carry its own `Coloring` so a triage table can render a categorical palette on a cohort column while gradient-ramping a financial-impact column. The portable shape is:

```typescript
tablePlot.Colorings.AddMapping(new CategoryKey(columnName), coloring);
```

The `CategoryKey` constructor takes the `DataColumn.Name` of the target column as its first argument. For hierarchical axes the constructor accepts a tuple of category values, but for `TablePlot` the single-name form is what binds the `Coloring` to a column.

**This is the per-column counter-shape to the plot-wide [HeatMap — cell measure (Z) and palette](#heatmap--cell-measure-z-and-palette) recipe above.** `HeatMap` has one cell-measure axis and one palette, so `Colorings.DefaultNumericReference = coloring` is the shortest portable route. `TablePlot` has N independent columns and N potential palettes, so `Colorings.AddMapping(new CategoryKey(columnName), coloring)` is the route — naively copying `DefaultNumericReference` from the HeatMap recipe colours **every** numeric column on the table with the same gradient, including columns that have no business being on a gradient.

**One `Coloring` carries one rule type.** Categorical (`AddStringColorRule`) and continuous (`AddContinuousColorRule`) rules cannot coexist on the same `Coloring` — pick one rule type per `Coloring` and add a separate `AddMapping` call for each target column. The Live-Preview / Recommendation entry point for a triage table typically ends up with two or three `Coloring` instances (one per column that needs a non-default palette) attached via two or three `AddMapping` calls.

**Cross-references.** This snippet is the per-column-conditional-coloring half of the matched pair driven by the [TablePlot vs CrossTablePlot — pick by interaction shape](../action/tableplot-vs-crosstableplot--pick-by-interaction-shape.md) decision rule in `action.md`. When a triage table also needs categorical priority order on the same cohort column the palette colours, pair this snippet with [Categorical sort order — `DataColumn.Properties.SetCustomSortOrder`](#categorical-sort-order--datacolumnpropertiessetcustomsortorder) above — anchor the palette's `Record` and the sort tuple on the same `as const` value list so adding a new cohort value forces the colour to be picked alongside the sort position; the type system surfaces the omission.

### Categorical column — one explicit colour per known value

When the colour story is "one colour per value of a string column" (cohort label, severity flag, suggested action), use a `CategoricalColorRule` built from one `AddStringColorRule(StringComparisonOperator.Equal, ConditionValue.CreateLiteral(value), color)` call per known value. Each call adds one rule with one condition to the `Coloring`; the collection of rules forms the categorical palette. Values not listed render in the engine-picked fallback colour — list every value you care about.

```typescript
const { CategoryKey } = Spotfire.Dxp.Data;
const { ConditionValue, StringComparisonOperator } = Spotfire.Dxp.Application.Visuals.ConditionalColoring;
const { Color } = System.Drawing;

const COHORT_COLORS = {
    "Workover candidate": Color.FromArgb(217,  83,  79),  // red
    "ALS tune":           Color.FromArgb(240, 173,  78),  // amber
    "Investigate now":    Color.FromArgb(249, 115,  22),  // orange
    "Monitor":            Color.FromArgb( 91, 192, 222),  // blue
    "Verify data":        Color.FromArgb(112, 128, 144),  // slate
} as const;

tablePlot.Colorings.Clear();
const cohort = tablePlot.Colorings.AddNew("Cohort");
for (const [value, color] of Object.entries(COHORT_COLORS)) {
    cohort.AddStringColorRule(
        StringComparisonOperator.Equal,
        ConditionValue.CreateLiteral(value),
        color,
    );
}
tablePlot.Colorings.AddMapping(new CategoryKey("suggested_action"), cohort);
```

Anchor the palette on a `const` map keyed by the cohort enum (or the `readonly` tuple the data function uses to validate the column) so the colour story stays in sync with the categorical sort order. Adding a new cohort value in one place forces the colour to be picked in the other; the `Record<typeof SUGGESTED_ACTION_VALUES[number], Color>` shape — same key tuple in both surfaces — is what surfaces the omission at compile time. See [Categorical sort order — `DataColumn.Properties.SetCustomSortOrder`](#categorical-sort-order--datacolumnpropertiessetcustomsortorder) for the matching sort-order setup.

### Numeric column — percentile-anchored gradient

When the colour story is "darker means bigger" on a numeric column (financial impact, days of runway, gap percent), use a `ContinuousColorRule` with `IntervalMode.Gradient` and percentile-anchored breakpoints. Percentile anchors (`CreatePercentileValue(p)`) keep the ramp meaningful across re-runs with different cohorts — the 75th percentile of *this run's* impact column is always "clearly worse than the median", regardless of absolute scale.

```typescript
const { IntervalMode, ConditionValue } = Spotfire.Dxp.Application.Visuals.ConditionalColoring;
const { Color } = System.Drawing;

const PALE   = Color.FromArgb(255, 246, 230);
const AMBER  = Color.FromArgb(255, 178,  76);
const ORANGE = Color.FromArgb(255, 120,  40);
const RED    = Color.FromArgb(200,   0,   0);

const impact = tablePlot.Colorings.AddNew("Daily gap (BOPD)");
const rule = impact.AddContinuousColorRule();
rule.IntervalMode = IntervalMode.Gradient;
rule.Breakpoints.Clear();
rule.Breakpoints.Add(ConditionValue.CreatePercentileValue(0),   PALE);
rule.Breakpoints.Add(ConditionValue.CreatePercentileValue(25),  AMBER);
rule.Breakpoints.Add(ConditionValue.CreatePercentileValue(75),  ORANGE);
rule.Breakpoints.Add(ConditionValue.CreatePercentileValue(100), RED);
tablePlot.Colorings.AddMapping(new CategoryKey("daily_gap_bopd"), impact);
```

**Why the raw `AddContinuousColorRule` shape here and not `applyContinuousPalette`?** The helper from [`utils/visualization.ts`](../utils/visualization.ts) takes `at: number` parameters and forces `ConditionValue.CreateLiteral` — it is the right shape for the HeatMap palette block above (literal anchors pinned to a script parameter) but cannot express percentile anchors. The per-column TablePlot case here usually wants percentile anchors (the colour story is comparative — "worst quartile in *this* run"), which is one of the cases the HeatMap section's *Raw API form* paragraph names as a reason to drop down to the raw API.

**`CreatePercentileValue` vs `CreateLiteral` — pick by story.**

- **Percentile** anchors (`ConditionValue.CreatePercentileValue(p)`) are robust to data-range shifts across re-runs. Use when the colour story is comparative ("worst quartile in this run"). The percentile is rendered against the column's distribution at evaluation time, so the ramp re-anchors with each refresh.
- **Literal** anchors (`ConditionValue.CreateLiteral(value)`) are stable across re-runs but shift in meaning as the data range shifts. Use when the colour story is absolute ("crossed the BRS-defined warning threshold"). This is the shape the [HeatMap — cell measure (Z) and palette](#heatmap--cell-measure-z-and-palette) snippet uses, for the same reason — pinning the warning colour to a script parameter, not to the rendered distribution.
- **Sentinel `MinValue` / `MaxValue`** (`ConditionValue.MinValue`, `ConditionValue.MaxValue`) accept the gradient endpoints when neither percentile nor literal is the right story — same auto-anchored shape `applyContinuousPalette` deliberately closes off (see the 2.20.0 lesson in `doc/skill-lessons.md` for the three traps the helper removes from the raw call surface).

### Idempotency

`tablePlot.Colorings.Clear()` once at the top of the coloring block is the simplest way to keep the script idempotent across re-runs — without it, every re-run appends new `Coloring` entries and the collection grows without bound. Pair the `Clear()` with the `SortInfos.Clear()` call on the same `TablePlot` (see the *TablePlot default sort — `SortInfos`* snippet, filed as a separate follow-up report) so both coloring and sort state are deterministic on re-run.
