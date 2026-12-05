/**
 * Categorical axis expressions.
 * Split from the toolkit's single visualization helper file; copy only the files you use.
 */
const { ScatterPlot, BarChart, HeatMap } = Spotfire.Dxp.Application.Visuals;
const { MarkerLayerVisualization, FeatureLayerVisualization } = Spotfire.Dxp.Application.Visuals.Maps;

/**
 * Wrap one or more column names as a CATEGORICAL axis expression
 * (`<[col]>` for one column, `<[a] NEST [b] NEST …>` for N columns).
 *
 * Spotfire distinguishes categorical (grouping/discrete) from continuous (value/measure)
 * axes. Categorical slots — Trellis.PanelAxis, BarChart.XAxis, HeatMap.XAxis/YAxis,
 * ScatterPlot.ShapeAxis, CrossTablePlot.RowAxis/ColumnAxis, MarkerLayerVisualization
 * .MarkerByAxis, FeatureLayerVisualization.GeometryByAxis, and any hierarchical
 * (NEST) expression — require the `<…>` wrapping. Passing a bare `[col]` throws AT
 * RUNTIME with `Error: Continuous expression not allowed.` and TypeScript compilation
 * does NOT catch it.
 *
 * Use this helper at every categorical axis assignment so the distinction is grep-able
 * and the wrapping never regresses:
 *
 *     chart.Trellis.PanelAxis.Expression = categoricalAxis(wellIdColumn);
 *     bar.XAxis.Expression = categoricalAxis("entity_id");
 *     heatmap.XAxis.Expression = categoricalAxis("month");
 *
 * For continuous axes (time, numeric Y, map lat/lon, aggregations), keep using bare
 * `[col]` brackets — those slots will reject `<…>` with the inverse error.
 *
 * For a drillable time axis use BinByDateTime on one date column, not NEST of date parts: see
 * guides/visualizations/drillable-time-axis.md.
 *
 * For hierarchical (multi-level) category axes, pass N columns; the helper joins
 * them with NEST inside a single `<…>` wrapper:
 *
 *     heatmap.YAxis.Expression  = categoricalAxis("chronic_pattern", "entity_id"); // <[chronic_pattern] NEST [entity_id]>
 *     crossTable.RowAxis.Expression = categoricalAxis("cohort", "entity_id");
 *
 * NEVER join columns inside a `<…>` wrapper with commas — Spotfire's expression
 * parser raises `expecting "GREATERTHAN", found ','` at runtime when it hits a
 * comma inside the wrapper. The lint rule W018 catches this exact pattern.
 *
 * **Multi-measure value axes.** When a chart's value axis carries more than one
 * aliased measure (`Sum([a]) as [A], Sum([b]) as [B]` — the tornado /
 * sensitivity-chart shape), the measure names live in the virtual
 * `Axis.Default.Names` column, and that column MUST appear on the category,
 * colour or trellis axis:
 *
 *     chart.XAxis.Expression = categoricalAxis(AXIS_COLUMN_NAMES);
 *
 * Any other category axis is accepted at construction and REJECTED AT RENDER
 * with `With multiple columns on the value axis, "(Column Names)" has to be
 * selected on the category axis or used to color by or trellis by` — no
 * exception reaches the script's catch, so the author's only signal is the
 * banner on the chart. Lint rule W033 flags a multi-measure Y axis whose
 * receiver has no `Axis.Default.Names` on X / Color / Trellis.PanelAxis.
 *
 * See `snippets/action.md` § "Use the `categoricalAxis` helper from `utils/axes.ts`".
 */
export function categoricalAxis(...columnNames: string[]): string {
    if (columnNames.length === 0) {
        throw new Error("categoricalAxis: at least one column name is required.");
    }
    // Hierarchical category axis: join with NEST inside a single `<…>` wrapper.
    // Single-column case collapses to `<[col]>`. Comma-separated columns inside
    // `<…>` are NOT valid syntax — the Spotfire expression parser raises
    // `expecting "GREATERTHAN", found ','`.
    return `<${columnNames.map((c) => `[${c}]`).join(" NEST ")}>`;
}

/**
 * The virtual column holding the names of the value-axis measures. A chart with
 * more than one measure on its value axis must use it on the category, colour or
 * trellis axis — Spotfire rejects any other category axis at render time. Pass
 * it through `categoricalAxis(AXIS_COLUMN_NAMES)` so the `<…>` wrapping is
 * applied like any other categorical slot.
 */
export const AXIS_COLUMN_NAMES = "Axis.Default.Names";
