/**
 * @spec-id utilities.visualization
 *
 * Visualization context extraction: axis expressions, chart type, data table.
 */

import { getColumnByName } from "./tables";

const { VisualTypeIdentifiers, ScatterPlot, LineChart, BarChart, CombinationChart, BoxPlot, WaterfallChart, HeatMap, ScatterPlot3D, PieChart, Treemap, ParallelCoordinatePlot, KpiChart } = Spotfire.Dxp.Application.Visuals;
const { ProbitPlot } = Spotfire.Dxp.Application.Visuals.Distributions;
const { MarkerLayerVisualization, FeatureLayerVisualization, Projection } = Spotfire.Dxp.Application.Visuals.Maps;
const { NumberFormatCategory, DecimalDigitsMode, NumberFormatter } = Spotfire.Dxp.Data.Formatters;
const { DataType } = Spotfire.Dxp.Data;

export interface VisualConfig {
    tableName: string;
    xAxisExpression: string | null;
    yAxisExpression: string | null;
    colorByExpression: string | null;
    trellisExpression: string | null;
    whereClauseExpression: string | null;
    chartType: string;
}

/**
 * Extract axis expressions, trellis, color-by, data table, and chart type
 * from the active visualization. Returns null if the visual type is unsupported.
 *
 * Written as a `TypeId` switch + `visual.As(T)` — NOT `instanceof` — by
 * necessity, not style: `Spotfire.Dxp.*` values are wrappers around .NET
 * document nodes and the API classes are type tokens with no prototype, so
 * `visual instanceof BarChart` throws `TypeError: Function has non-object
 * prototype 'undefined' in instanceof check` (lint E016). See
 * `snippets/general/document-nodes-are-wrappers.md`.
 */
export function extractVisualConfig(visual: Spotfire.Dxp.Application.Visual): VisualConfig | null {
    switch (visual.TypeId) {
        case VisualTypeIdentifiers.ScatterPlot: {
            const viz = visual.As(ScatterPlot)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "ScatterPlot",
            };
        }
        case VisualTypeIdentifiers.LineChart: {
            const viz = visual.As(LineChart)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "LineChart",
            };
        }
        case VisualTypeIdentifiers.BarChart: {
            const viz = visual.As(BarChart)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "BarChart",
            };
        }
        case VisualTypeIdentifiers.CombinationChart: {
            const viz = visual.As(CombinationChart)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "CombinationChart",
            };
        }
        case VisualTypeIdentifiers.BoxPlot: {
            const viz = visual.As(BoxPlot)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "BoxPlot",
            };
        }
        case VisualTypeIdentifiers.WaterfallChart: {
            const viz = visual.As(WaterfallChart)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "WaterfallChart",
            };
        }
        case VisualTypeIdentifiers.HeatMap: {
            const viz = visual.As(HeatMap)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "HeatMap",
            };
        }
        case VisualTypeIdentifiers.ScatterPlot3D: {
            const viz = visual.As(ScatterPlot3D)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "ScatterPlot3D",
            };
        }
        case VisualTypeIdentifiers.PieChart: {
            const viz = visual.As(PieChart)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: null,
                yAxisExpression: viz.SectorSizeAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "PieChart",
            };
        }
        case VisualTypeIdentifiers.Treemap: {
            const viz = visual.As(Treemap)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.HierarchyAxis.Expression as string || null,
                yAxisExpression: viz.SizeAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "Treemap",
            };
        }
        case VisualTypeIdentifiers.ParallelCoordinatePlot: {
            const viz = visual.As(ParallelCoordinatePlot)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: null,
                yAxisExpression: null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "ParallelCoordinatePlot",
            };
        }
        case VisualTypeIdentifiers.ProbitPlot: {
            const viz = visual.As(ProbitPlot)!;
            const table = viz.Data.DataTableReference;
            if (table == null) return null;
            return {
                tableName: table.Name as string,
                xAxisExpression: viz.XAxis.Expression as string || null,
                yAxisExpression: viz.YAxis.Expression as string || null,
                colorByExpression: viz.ColorAxis.Expression as string || null,
                trellisExpression: viz.Trellis?.PanelAxis?.Expression as string || null,
                whereClauseExpression: viz.Data.WhereClauseExpression as string || null,
                chartType: "ProbitPlot",
            };
        }
        default:
            return null;
    }
}

/**
 * Get the main data table from a visual (via Visualization cast).
 * Throws if the visual cannot be cast or has no data table.
 *
 * If the question is "is this visual bound to the table I mean?" use
 * `isBoundToTable(viz, table)` instead of comparing the returned reference
 * with `===` / `!==` — see that helper for why reference identity is not a
 * reliable test on document nodes.
 */
export function getVisualDataTable(
    visual: Spotfire.Dxp.Application.Visual
): Spotfire.Dxp.Data.DataTable {
    const visualization = visual.As(Spotfire.Dxp.Application.Visuals.Visualization);
    if (visualization == null) {
        throw new Error("Could not cast visual to Visualization.");
    }
    const table = visualization.Data.DataTableReference;
    if (table == null) {
        throw new Error("No data table associated with visualization.");
    }
    return table;
}

/**
 * Is this visualization bound to `table`?
 *
 * Compares table **names**, not object identity: `DataTableReference` hands back
 * a fresh wrapper around the .NET node on each access, so `!==` against the
 * script's own reference is not a reliable test and can admit visualizations
 * built over other tables — which then receive expressions naming columns they
 * do not have. The failure is silent (no throw), which is what makes the
 * reference-compare idiom dangerous; lint W034 flags it.
 *
 *     for (const visual of page.Visuals) {
 *         const viz = visual.As(Visualization);
 *         if (viz == null || !isBoundToTable(viz, sourceTable)) continue;
 *         viz.Data.WhereClauseExpression = cohortFilterExpression;
 *     }
 */
export function isBoundToTable(
    viz: Spotfire.Dxp.Application.Visuals.Visualization,
    table: Spotfire.Dxp.Data.DataTable
): boolean {
    const bound = viz.Data.DataTableReference;
    return bound != null && (bound.Name as string) === (table.Name as string);
}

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
 *     bar.XAxis.Expression = categoricalAxis("well_id");
 *     heatmap.XAxis.Expression = categoricalAxis("month");
 *
 * For continuous axes (time, numeric Y, map lat/lon, aggregations), keep using bare
 * `[col]` brackets — those slots will reject `<…>` with the inverse error.
 *
 * For hierarchical (multi-level) category axes, pass N columns; the helper joins
 * them with NEST inside a single `<…>` wrapper:
 *
 *     heatmap.YAxis.Expression  = categoricalAxis("chronic_pattern", "well_id"); // <[chronic_pattern] NEST [well_id]>
 *     crossTable.RowAxis.Expression = categoricalAxis("cohort", "well_id");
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
 * See `snippets/action.md` § "Use the `categoricalAxis` helper from `utils/visualization.ts`".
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

/**
 * Apply the per-visualization Title + Description that the insight agent
 * produced for THIS chart (one (title, description) pair per chart — distinct
 * from the insight card's own title/description).
 *
 * Sentinel-safe: empty strings (the runtime's "not supplied" default for
 * required `String` script parameters) are skipped, so an empty description
 * never pushes a blank description bar onto the chart. Setting
 * `ShowDescription = true` is required because descriptions are hidden by
 * default.
 *
 * Available on every concrete Visualization subtype (BarChart, LineChart,
 * ScatterPlot, PieChart, CombinationChart, TablePlot, KpiChart, CrossTablePlot,
 * SummaryTable, etc.). Not available on HtmlTextArea.
 *
 * See `snippets/action.md` § "Visualization Title and Description".
 */
export function applyVizContext(
    viz: Spotfire.Dxp.Application.Visuals.Visualization,
    title: string,
    description: string
): void {
    if (title) {
        viz.Title = title;
    }
    if (description) {
        viz.Description = description;
        viz.ShowDescription = true;
    }
}

/**
 * One KPI tile in a {@link addKpiChart} call. Each tile becomes a
 * `KpiContent` whose inner `KpiVisualization` binds to its own copy of
 * `table` and renders a single aliased aggregation on its own Y scale.
 */
export interface KpiTile {
    /** Tile title shown above the value. Requires `showTitlesForKpis` (the helper default). */
    title: string;
    /**
     * Single aggregated Y-axis expression. MUST include `as [Display Name]` —
     * the helper throws otherwise, because without the alias the tile label
     * renders as the raw expression string.
     *
     * The comma-joined multi-measure alias syntax used on `BarChart` Y axes
     * (`Sum([a]) as [A], Sum([b]) as [B], ...`) does NOT apply here — each
     * tile takes a single aliased aggregate. Pass one `KpiTile` per metric.
     * Commas *inside* a function call or a bracketed column name are fine
     * (`Count(If([c] = "A", [k])) as [T]`, `Sum([Revenue, net]) as [R]`);
     * only a comma at bracket depth zero is rejected, because that is the
     * multi-measure alias syntax.
     */
    expression: string;
    /**
     * Optional flat tile color, applied via `viz.ColorAxis.DefaultColor`.
     * Use when there is no color-by column and the card's `CustomIcon` SVG
     * thumbnail uses a coordinated palette (the thumbnail and the
     * visualization the action script places must be visually coherent).
     */
    color?: JsType<System.Drawing.Color>;
    /**
     * Override the helper's default `ShowSparkline = false`. Only set to
     * `true` when the bound table has a time dimension worth plotting beneath
     * the headline number — for single-row snapshot tables (the common KPI
     * card shape), the API default `true` reserves vertical space for an
     * empty sparkline area and the tile's number floats inside a half-empty
     * box.
     */
    showSparkline?: boolean;
}

/**
 * Options for the outer {@link Spotfire.Dxp.Application.Visuals.KpiChart}.
 */
export interface KpiChartOptions {
    /**
     * Show each tile's `KpiContent.Title` above the value. Defaults to `true`.
     *
     * The helper always re-asserts this on the chart after applying
     * `newRowPerKpi`, because the underlying property only takes effect when
     * `NewRowPerKpi` is `false` (also the API default) — flipping
     * `newRowPerKpi` to `true` to stack tiles vertically silently drops the
     * per-tile titles unless `showTitlesForKpis` is re-asserted.
     */
    showTitlesForKpis?: boolean;
    /**
     * Group tiles for each KPI on their own row. Defaults to `false` (the API
     * default — tiles flow left-to-right and wrap).
     */
    newRowPerKpi?: boolean;
}

/**
 * A comma outside every bracket — the BarChart multi-measure alias syntax
 * (`Sum([a]) as [A], Sum([b]) as [B]`). Commas inside a function call
 * (`If(...)`, `Case ...`, `Substitute(...)`, `Percentile(...)`) or inside a
 * bracketed column name (`[Revenue, net]` is legal in Spotfire) are at depth
 * ≥ 1 and pass. Module-private on purpose: it encodes `addKpiChart`'s guard
 * contract, not a general expression parser.
 */
function hasTopLevelComma(expression: string): boolean {
    let depth = 0;
    for (const ch of expression) {
        if (ch === "(" || ch === "[") depth += 1;
        else if (ch === ")" || ch === "]") depth -= 1;
        else if (ch === "," && depth === 0) return true;
    }
    return false;
}

/**
 * Construct a {@link Spotfire.Dxp.Application.Visuals.KpiChart} with one
 * tile per metric, binding `table` to every inner `KpiVisualization`.
 *
 * Use a KpiChart (not a BarChart with `<[Axis.Default.Names]>` on X and a
 * comma-aliased multi-measure Y) when the headline metrics have mixed units
 * — counts vs. rates vs. percentages vs. currency. A BarChart forces every
 * Y measure onto one shared scale, so any single large-magnitude metric
 * crushes the others into near-zero slivers. Each KPI tile gets its own Y
 * scale by construction.
 *
 * Removes four traps the raw API silently accepts:
 *
 *  - **The outer `Data` node is not the panel's data node.** The API exposes
 *    `KpiChart.Data`, but each tile owns its own `VisualizationData`; the
 *    outer node is only a two-way mirror of the *active* tile's `Data`
 *    (`KpiChart.SyncDataToKpiVisualization` → `ActiveKpi.Data.InitFrom(Data)`,
 *    which copies `DataTableReference`, `MarkingReference`, `Filterings`,
 *    `WhereClauseExpression`, `MarkingCombinationMethod`;
 *    `LimitingMarkingsEmptyBehavior` / `…Message` are not mirrored at all).
 *    So `kpi.Data.DataTableReference = …`, `kpi.Data.Filterings.Add(marking)`,
 *    `kpi.Data.WhereClauseExpression = …` compile, throw nothing, and reach
 *    at most ONE tile — never the others — while a sibling chart wired the
 *    same way narrows correctly. The helper applies `table` only to inner
 *    `content.Visualization`; apply markings, filterings and where clauses
 *    the same way, per tile (lint W041):
 *
 *        for (const tile of kpi.KpiCollection) {
 *            ensureFilteringMarking(tile.Visualization, marking);
 *            tile.Visualization.Data.LimitingMarkingsEmptyBehavior =
 *                LimitingMarkingsEmptyBehavior.ShowAll;
 *        }
 *
 *  - **No `AutoConfigure()` call.** `kpi.AutoConfigure()` does not seed any
 *    tiles; the helper seeds them explicitly from `tiles[]`, so callers
 *    can't reach for the no-op shortcut.
 *  - **One tile per metric.** `tiles: KpiTile[]` (one Y expression per
 *    `KpiTile`) makes the per-tile-Y-scale shape the only shape — there is
 *    no comma-joined multi-measure Y slot to misuse.
 *  - **`ShowSparkline` flipped to the common-case default.** Helper default
 *    is `false` (opposite of the API default), matching single-row snapshot
 *    tables; opt in per-tile when a series is actually worth plotting.
 *
 * Runtime guards reject the two failure modes that compile but render badly:
 *
 *  - `tiles.length === 0` — raw API produces an empty KpiChart silently.
 *  - `expression` missing ` as [` — tile label would render as the raw
 *    expression string (e.g., `Sum([Underperformers]) as ...`).
 *  - `expression` containing a top-level comma (bracket depth zero — see
 *    `hasTopLevelComma`; commas inside `If(...)`, `Case ...`, `Substitute(...)`
 *    or a `[Revenue, net]` column name are legal and pass) — almost certainly
 *    the BarChart multi-measure alias syntax mistakenly pasted into one tile;
 *    the hint points at the per-tile array.
 *
 * See `snippets/visualizations.md` § "KPI Chart" for the design pattern
 * (`brs-to-tdd/patterns/kpi-card.md`) and a raw-API equivalent for callers
 * who need full expression flexibility.
 */
export function addKpiChart(
    page: Spotfire.Dxp.Application.Page,
    table: Spotfire.Dxp.Data.DataTable,
    tiles: KpiTile[],
    options?: KpiChartOptions,
): Spotfire.Dxp.Application.Visuals.KpiChart {
    if (tiles.length === 0) {
        throw new Error("addKpiChart: at least one tile is required.");
    }
    for (const tile of tiles) {
        if (!tile.expression.includes(" as [")) {
            throw new Error(
                `addKpiChart: tile "${tile.title}" expression must include ` +
                `\` as [Display Name]\` — got: ${tile.expression}`,
            );
        }
        if (hasTopLevelComma(tile.expression)) {
            throw new Error(
                `addKpiChart: tile "${tile.title}" expression contains a comma — ` +
                `the BarChart multi-measure alias syntax does not apply to KpiChart. ` +
                `Pass one tile per metric in the \`tiles\` array instead. Got: ${tile.expression}`,
            );
        }
    }

    const kpi = page.Visuals.AddNew(KpiChart);
    // Apply NewRowPerKpi first because ShowTitlesForKpis only takes effect
    // when NewRowPerKpi is false (the API default); the API silently drops
    // ShowTitlesForKpis when NewRowPerKpi is flipped later. We always
    // re-assert ShowTitlesForKpis after NewRowPerKpi to make the order
    // irrelevant for callers.
    if (options?.newRowPerKpi !== undefined) {
        kpi.NewRowPerKpi = options.newRowPerKpi;
    }
    kpi.ShowTitlesForKpis = options?.showTitlesForKpis ?? true;

    for (const tile of tiles) {
        const content = kpi.KpiCollection.AddNew();
        content.Title = tile.title;
        const viz = content.Visualization;
        viz.Data.DataTableReference = table;
        viz.YAxis.Expression = tile.expression;
        viz.ShowSparkline = tile.showSparkline ?? false;
        if (tile.color !== undefined) {
            viz.ColorAxis.DefaultColor = tile.color;
        }
    }

    return kpi;
}

/**
 * Give every number slot of a visualization's `Formatting` object a new
 * formatter of its own data type, configured by `configure`, and assign
 * it. Shared by {@link applyIntegerFormat}, {@link applyNumberFormat} and
 * {@link applyPercentageFormat}.
 *
 * Non-obvious points the API spreads across multiple classes (verified
 * in Spotfire 74.0 through `run_verification`):
 *
 *  - **The slots of a new chart are `null`.** `Formatting` exposes the
 *    `IntegerFormatter`, `LongIntegerFormatter`, `RealFormatter`,
 *    `SingleRealFormatter` and `CurrencyFormatter` slots, and on a new
 *    chart they are `null` even after `AutoConfigure()` and the axis
 *    expressions: `null` means "use the column's format". Changing the
 *    formatters already in the slots therefore changes nothing on a new
 *    chart. Create a formatter and **assign** it to the slot.
 *  - **Each slot takes a formatter of its own data type.** Create it from
 *    the slot's type: `DataType.Integer.CreateLocalizedFormatter()` for
 *    `IntegerFormatter`, `DataType.Real…` for `RealFormatter`, and so on,
 *    narrowed with `.Cast(NumberFormatter)`. A formatter of another type,
 *    e.g. a Real formatter in `IntegerFormatter`, fails a debug assertion
 *    in Spotfire, which in a debug build stops Spotfire with a dialog.
 *    Never create every slot's formatter from one column's data type.
 *  - **Only the slot of the axis value's data type matters.** The sum of
 *    a Real column is Real, so `RealFormatter` alone formats it. Setting
 *    every number slot covers expressions whose type is not known in
 *    advance.
 *  - **`new NumberFormatter()` throws.** The constructor is documented
 *    `@deprecated, will throw at runtime`; use the factory above.
 *  - **`DecimalDigits` is silently ignored unless `DecimalDigitsMode`
 *    is `Specific`.** The default `Auto` mode picks digits per value.
 *  - **Configure before assigning.** The `LongIntegerFormatter` and
 *    `SingleRealFormatter` setters store a read-only copy of the
 *    formatter, so changes made after the assignment are lost.
 */
function setNumberFormatters(
    formatting: Spotfire.Dxp.Application.Visuals.Formatting,
    configure: (formatter: Spotfire.Dxp.Data.Formatters.NumberFormatter) => void,
): void {
    const create = (dataType: Spotfire.Dxp.Data.DataType) => {
        const formatter = dataType.CreateLocalizedFormatter().Cast(NumberFormatter);
        configure(formatter);
        return formatter;
    };
    formatting.IntegerFormatter = create(DataType.Integer);
    formatting.LongIntegerFormatter = create(DataType.LongInteger);
    formatting.RealFormatter = create(DataType.Real);
    formatting.SingleRealFormatter = create(DataType.SingleReal);
}

/**
 * Format a visualization axis as **whole numbers with grouping** (e.g.
 * `1234567` → `1,234,567`). Use on `viz.YAxis.Scale.Formatting`,
 * `viz.XAxis.Scale.Formatting`, or `viz.ColorAxis.Scale.Formatting` for
 * any ScaleAxis-based chart (`BarChart`, `LineChart`, `ScatterPlot`,
 * `CombinationChart`, …) when the axis is bound to a user-supplied
 * column or to a mixed expression that has no single source column to
 * inherit a `column.Properties.Formatter` from. For agent-owned tables,
 * prefer {@link setColumnNumberFormat} so every chart bound to the
 * table inherits the format consistently. Call it after the axis
 * expression is set. See {@link setNumberFormatters} for what the API
 * requires.
 */
export function applyIntegerFormat(
    formatting: Spotfire.Dxp.Application.Visuals.Formatting,
): void {
    setNumberFormatters(formatting, (f) => {
        f.Category = NumberFormatCategory.Number;
        f.DecimalDigitsMode = DecimalDigitsMode.Specific;
        f.DecimalDigits = 0;
        f.GroupSeparatorEnabled = true;
    });
}

/**
 * Format a visualization axis with a fixed number of `decimalDigits`
 * (default `0`) and grouping (`1234.5` → `1,234.5`). Same call shape as
 * {@link applyIntegerFormat}.
 *
 * For axes bound to a single agent-owned column, prefer
 * {@link setColumnNumberFormat} — it sets the format on the bound
 * `DataColumn` once at the production site, and every chart that later
 * binds to the table inherits it.
 */
export function applyNumberFormat(
    formatting: Spotfire.Dxp.Application.Visuals.Formatting,
    decimalDigits: number = 0,
): void {
    setNumberFormatters(formatting, (f) => {
        f.Category = NumberFormatCategory.Number;
        f.DecimalDigitsMode = DecimalDigitsMode.Specific;
        f.DecimalDigits = decimalDigits;
        f.GroupSeparatorEnabled = true;
    });
}

/**
 * Format a visualization axis as a **percentage** with `decimalDigits`
 * digits (default `1`). The displayed value is the bound number
 * multiplied by 100 with a `%` suffix — so a column of fractions like
 * `0.15` renders as `15.0 %`, not `0.15 %`. Use for axes whose value is
 * already a fraction; do *not* multiply by 100 in the axis expression
 * as well. For agent-owned tables, prefer {@link setColumnNumberFormat}
 * with `{ percentage: true }`.
 */
export function applyPercentageFormat(
    formatting: Spotfire.Dxp.Application.Visuals.Formatting,
    decimalDigits: number = 1,
): void {
    setNumberFormatters(formatting, (f) => {
        f.Category = NumberFormatCategory.Percentage;
        f.DecimalDigitsMode = DecimalDigitsMode.Specific;
        f.DecimalDigits = decimalDigits;
    });
}

/**
 * Set the displayed number format on a single column of `table`. This
 * is the **default** path for agent-owned tables (supporting tables
 * built via the `addOrReuse*` helpers, `Tables.Add(name, dataFlow)`,
 * persistent data-function outputs) — the format is set once at the
 * production site, every chart bound to the column inherits it, and
 * the result is invariant to chart-construction timing.
 *
 * **Required** for `KpiChart` headline tiles: the big number on each
 * tile is sourced from the bound `DataTable` column's
 * `Properties.Formatter`, *not* from `KpiYAxis.Formatting` (which
 * controls only the hidden sparkline scale). Mutating
 * `KpiYAxis.Formatting…DecimalDigits` has no effect on the headline
 * value and is the most common cause of "I set DecimalDigits = 0 but
 * the tile still shows 12.00".
 *
 * Non-obvious points the API spreads across multiple classes:
 *
 *  - **`new NumberFormatter()` throws.** The constructor is
 *    `@deprecated, throws at runtime`. The canonical factory is
 *    `column.Properties.DataType.CreateLocalizedFormatter()`, which
 *    returns `IDataFormatter` — narrow it via the strongly-typed
 *    `.Cast(NumberFormatter)` API method (which performs a real
 *    runtime type-check); do **not** reach for `as unknown as
 *    NumberFormatter`, which bypasses the check.
 *  - **`column.Properties.Formatter.Clone()` also throws.** `Formatter`
 *    is typed as `IDataFormatter`, and `Clone()` is not exposed to
 *    script (`current.Clone is not a function` at runtime). The factory
 *    above is the only working path.
 *  - **`DecimalDigits` is silently ignored unless `DecimalDigitsMode`
 *    is `Specific`.** The default `Auto` mode picks digits per value
 *    (yielding the familiar `12.00` / `1234.50` output).
 *  - **`GroupSeparatorEnabled` has no effect on `Percentage`.** The
 *    helper skips setting it when `options.percentage` is `true`.
 *
 * @param table — the `DataTable` that owns the column (must be
 *   agent-derived; never call this on a user-supplied table whose
 *   formatting policy the agent doesn't own).
 * @param columnName — the column to format. Throws if absent.
 * @param options.decimalDigits — defaults to `0`.
 * @param options.useGrouping — defaults to `true`. Ignored when
 *   `percentage` is `true`.
 * @param options.percentage — when `true`, format as percent
 *   (`Category = Percentage`). The displayed value is the bound number
 *   multiplied by 100 with a `%` suffix.
 */
export function setColumnNumberFormat(
    table: Spotfire.Dxp.Data.DataTable,
    columnName: string,
    options: { decimalDigits?: number; useGrouping?: boolean; percentage?: boolean } = {},
): void {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (!table.Columns.TryGetValue(columnName, out.out)) {
        throw new Error(
            `setColumnNumberFormat: table '${table.Name}' has no column '${columnName}'.`,
        );
    }
    const col = out.value!;
    const fmt = col.Properties.DataType.CreateLocalizedFormatter().Cast(NumberFormatter);
    fmt.Category = options.percentage
        ? NumberFormatCategory.Percentage
        : NumberFormatCategory.Number;
    fmt.DecimalDigitsMode = DecimalDigitsMode.Specific;
    fmt.DecimalDigits = options.decimalDigits ?? 0;
    if (!options.percentage) {
        fmt.GroupSeparatorEnabled = options.useGrouping ?? true;
    }
    col.Properties.Formatter = fmt;
}

/**
 * Apply a continuous gradient palette to a `Coloring` instance —
 * either `hm.Colorings.AddNew(name)` on a `HeatMap` (where
 * `Coloring` is a member of a per-visual `ColoringCollection` keyed
 * on `CategoryKey`) or `<marker|feature>.ColorAxis.Coloring` on a
 * map layer (where `Coloring` is the singular coloring on a
 * `ColorAxis`). Both surfaces return the same `Coloring` class and
 * accept the same `AddContinuousColorRule()` recipe, so the same
 * helper drives both.
 *
 * Closes off three silent-failure traps in the raw API that the
 * `AddContinuousColorRule()` shape leaves open:
 *
 *  - **Auto-anchored breakpoints.** `ConditionValue` exposes four
 *    factories: `CreateLiteral`, `MinValue`, `MaxValue`, and
 *    `CreatePercentileValue`. The latter three anchor the colour
 *    story to the rendered data range, so the same value renders
 *    a different shade across runs (or across two visuals with
 *    different rendered ranges — the failure mode that motivated
 *    this helper). The helper's `at: number` parameter forces
 *    `CreateLiteral` and removes the three auto-anchor factories
 *    from the call surface.
 *  - **Default `IntervalMode`.** A freshly-created continuous
 *    rule renders as discrete colour bands until `IntervalMode`
 *    is set to `Gradient`. The default produces step rendering
 *    that looks intentional and is easy to miss. The helper
 *    sets `IntervalMode.Gradient` unconditionally.
 *  - **Pre-existing breakpoints.** `AddContinuousColorRule()` may
 *    carry default breakpoints that blend with caller-added ones;
 *    the helper calls `Breakpoints.Clear()` before adding.
 *
 * The helper is the mechanical-boilerplate layer. Project-specific
 * palettes (e.g. a four-stop severity palette pinned to a BRS
 * threshold parameter) stay in the calling script as a thin
 * function that calls this helper with domain-specific stops — see
 * snippets/visualizations.md § "Marker-layer palette — own the
 * gradient via `ColorAxis.Coloring`" for the
 * `applySeverityPalette(coloring, threshold)` pattern.
 *
 * Caller obtains the `Coloring` instance via the visual-type-
 * specific access path:
 *  - `HeatMap`: `hm.Colorings.Clear(); const c = hm.Colorings.AddNew(name); ...; hm.Colorings.DefaultNumericReference = c;`
 *  - Marker / feature layer: `layer.ColorAxis.Coloring.Clear(); ...`
 *
 * @param coloring — the target `Coloring` instance (already cleared
 *   of any prior rules by the caller; the helper clears only the
 *   new rule's `Breakpoints` collection).
 * @param stops — ordered list of `(at, color)` breakpoints. Order
 *   matches the rendered gradient direction: lowest `at` first.
 *   Use the same numeric domain as the bound `ColorAxis.Expression`
 *   (or `MeasureAxis.Expression` for `HeatMap`) — a `gap_pct`
 *   column carrying fractions like `0.27` takes literal stops at
 *   `0.0`, `0.20`, etc., **not** at `0`, `20`.
 */
export function applyContinuousPalette(
    coloring: Spotfire.Dxp.Application.Visuals.ConditionalColoring.Coloring,
    stops: ReadonlyArray<{ at: number; color: JsType<System.Drawing.Color> }>,
): void {
    const { IntervalMode, ConditionValue } = Spotfire.Dxp.Application.Visuals.ConditionalColoring;
    const rule = coloring.AddContinuousColorRule();
    rule.IntervalMode = IntervalMode.Gradient;
    rule.Breakpoints.Clear();
    for (const stop of stops) {
        rule.Breakpoints.Add(ConditionValue.CreateLiteral(stop.at), stop.color);
    }
}

/**
 * Axis configuration for {@link addMarkerLayer}. The grouping axis
 * `markerBy` is required because a marker layer without it folds every
 * bound-table row into a single collapsed marker for the entire pane.
 */
export interface MarkerLayerAxes {
    /**
     * Continuous X expression — longitude on a geographical map or x on a
     * cartesian pane. Use bare brackets: `[longitude]`. Wrapping in `<…>`
     * throws *"Continuous expression not allowed"* at runtime. For
     * cross-table positional data, wrap in an aggregation:
     * `` `Avg([PositionalTable].[${longitudeColumn}])` `` (W008 applies).
     */
    x: string;
    /** Continuous Y expression — latitude or cartesian y. Same rules as `x`. */
    y: string;
    /**
     * REQUIRED entity-grouping axis (categorical). Pass
     * `categoricalAxis(entityKeyColumn)`. Without this the layer treats the
     * bound table as having no group key and renders **one collapsed marker**
     * for the entire pane (every aggregation computed across the whole
     * table). One-row-per-entity tables mask this — the layer renders one
     * marker per row by accident — but per-window aggregates / time-series
     * collapse silently without it. Replaces lint rule W010 for callers
     * that go through this helper.
     */
    markerBy: string;
    /** Optional color axis. Use `categoricalAxis(col)` for categorical color-by. */
    color?: string;
    /** Optional size axis (continuous). */
    size?: string;
    /** Optional shape axis (categorical). Use `categoricalAxis(col)`. */
    shape?: string;
}

/**
 * Axis configuration for {@link addFeatureLayer}. The grouping axis
 * `geometryBy` is required for the same reason as `markerBy` on a marker
 * layer (`FeatureLayerVisualization` has no `MarkerByAxis` property — the
 * grouping axis is named differently per layer kind).
 */
export interface FeatureLayerAxes {
    /**
     * REQUIRED entity-grouping axis (categorical). Pass
     * `categoricalAxis(entityKeyColumn)`. Without this the layer treats the
     * bound table as having no group key and renders **one collapsed
     * feature** for the entire pane. Replaces lint rule W010 for callers
     * that go through this helper.
     */
    geometryBy: string;
    /** Optional color axis (per-feature metric, typically `Avg([metric])`). */
    color?: string;
}

/**
 * Options shared by {@link addMarkerLayer} and {@link addFeatureLayer}.
 */
export interface MapLayerOptions {
    /**
     * Optional `Data.WhereClauseExpression` to scope the layer's rows. Same
     * semantics as on any other Visualization. The expression is a Spotfire
     * expression string (e.g., `` `[${entityKey}] in (${idList})` ``).
     */
    whereClause?: string;
}

/**
 * Feature-layer-only options (in addition to {@link MapLayerOptions}).
 */
export interface FeatureLayerOptions extends MapLayerOptions {
    /**
     * Geocoding table to add to `layer.GeocodingTableReferences` when plot
     * data and geometry data live in separate tables. The bound `table`
     * argument stays the **aggregate-driver** (per-region metrics) table;
     * the geocoding side supplies the geometry column. A `DataRelation`
     * joining the two tables on the region-key column(s) must be registered
     * separately (via `ensureRelation`) before this helper is called.
     */
    geocodingTable?: Spotfire.Dxp.Data.DataTable;
}

/**
 * Add a marker layer to `map`, bound to `table`, with the axis assignments
 * and brush-and-link marking required to participate in the page's marking
 * coordination. Pass `marking = null` to explicitly opt out — the layer
 * still renders but does not highlight on marking selections.
 *
 * Removes three traps the raw `MarkerLayerVisualization` API silently
 * accepts:
 *
 *  - **`MarkerByAxis` is required.** `axes.markerBy` is a required field —
 *    forgetting it is a compile error. Without it, the raw API renders one
 *    collapsed marker per pane with every aggregation computed across the
 *    whole bound table (lint rule W010 catches this on raw-API callers).
 *  - **`Data.MarkingReference` is required.** Marker layers have no
 *    `AutoConfigure()` step, so the "after `AutoConfigure()`" rule from
 *    `snippets/action.md` § Coordinating Markings Across Visualizations has
 *    no anchor to apply to; the layer's default `MarkingReference` is
 *    **unset** (NOT the document default), so omitting the assignment
 *    silently disengages the layer from brush-and-link while peer non-map
 *    visuals on the same page wire markings correctly. The `marking`
 *    parameter is required positionally — pass `null` to opt out
 *    explicitly (lint rule W013 catches this on raw-API callers).
 *  - **`OutParam.create + .value!` ceremony.** Hidden by the helper; the
 *    typed `MarkerLayerVisualization` is the return value.
 *
 * The caller still picks which table to bind. For the separate-tables case
 * (plot data in one table, positional info in another), pass the
 * **aggregate-driver** table (one row per marker → typically the table
 * holding the metric values that drive size / color / shape) — NOT the
 * positional table — and reference positional columns via qualified
 * `Avg([PositionalTable].[col])` axes after registering the relation with
 * `ensureRelation(document, aggregateTable, positionalTable, expr)`. See
 * `snippets/visualizations.md` § "Marker layer — point data (separate plot
 * / positional tables)" for the worked example.
 *
 * See `snippets/visualizations.md` § "Map Chart layers" for the design
 * pattern and a raw-API equivalent for callers who need explicit layer-add
 * ordering or `LayerVisibility` toggling.
 */
export function addMarkerLayer(
    map: Spotfire.Dxp.Application.Visuals.Maps.MapChart,
    table: Spotfire.Dxp.Data.DataTable,
    axes: MarkerLayerAxes,
    marking: Spotfire.Dxp.Data.DataMarkingSelection | null,
    options?: MapLayerOptions,
): Spotfire.Dxp.Application.Visuals.Maps.MarkerLayerVisualization {
    const out = OutParam.create(MarkerLayerVisualization);
    // AddNewMarkerLayer out-params the rendering MarkerLayerVisualization
    // AND returns the owning MapChartDataLayer (which extends
    // MapChartLayer). The two carry different properties: axis / marking /
    // shape live on the MarkerLayerVisualization (the out-param); the
    // per-layer Projection lives on the MapChartLayer (the return value),
    // because `Projection` is defined on `MapChartLayer` — not on
    // `LayerVisualization`, which is what `MarkerLayerVisualization`
    // extends. We capture both.
    const dataLayer = map.Layers.AddNewMarkerLayer(table, out.out);
    const layer = out.value!;
    layer.XAxis.Expression = axes.x;
    layer.YAxis.Expression = axes.y;
    layer.MarkerByAxis.Expression = axes.markerBy;
    if (axes.color !== undefined) {
        layer.ColorAxis.Expression = axes.color;
    }
    if (axes.size !== undefined) {
        layer.SizeAxis.Expression = axes.size;
    }
    if (axes.shape !== undefined) {
        layer.ShapeAxis.Expression = axes.shape;
    }
    if (options?.whereClause !== undefined) {
        layer.Data.WhereClauseExpression = options.whereClause;
    }
    // Per-layer projection: each MapChartLayer carries its OWN Projection
    // that defaults to Projection.Wgs84. Setting map.Projection = None does
    // NOT propagate to layers, so a cartesian MapChart (wafer map, die
    // layout, floor plan) raises "Could not project EPSG:4326 to None" at
    // render time unless every layer is also pinned to None. Mirror the
    // chart's projection here so callers going through the helper get the
    // rule for free; raw-API callers must do this themselves. The property
    // lives on the MapChartDataLayer captured above, NOT on the
    // MarkerLayerVisualization out-param. See `snippets/visualizations.md`
    // § "Cartesian MapChart requires three projection assignments, not
    // one".
    if (map.Projection === Projection.None) {
        dataLayer.Projection = Projection.None;
    }
    // MarkingReference assignment is unconditional and last — marker layers
    // have no AutoConfigure() to reset it, but ordering still matters
    // relative to any future API changes (e.g., a layer-level convenience
    // method that might reset the slot). Last-write-wins is the safest
    // shape and mirrors the post-AutoConfigure() pattern used by every
    // chart-level visual in `snippets/action.md`.
    layer.Data.MarkingReference = marking;
    return layer;
}

/**
 * Add a feature layer to `map`, bound to `table`, with axis assignments and
 * brush-and-link marking. Same trap-removal contract as
 * {@link addMarkerLayer} — `axes.geometryBy` is required (lint rule W010),
 * `marking` is required positionally with `null` opt-out (lint rule W013),
 * and the `OutParam.create + .value!` ceremony is hidden.
 *
 * For the separate-tables case (per-region metrics in one table, polygon
 * geometry in another), bind `table` to the **aggregate-driver** (per-region
 * metrics) table and pass the geometry table as `options.geocodingTable` —
 * the helper adds it to `layer.GeocodingTableReferences`. A `DataRelation`
 * joining the two tables on the region-key column(s) must be registered
 * separately (via `ensureRelation`) before this helper is called.
 *
 * See `snippets/visualizations.md` § "Feature layer — separate plot /
 * geocoding tables" for the worked example.
 */
export function addFeatureLayer(
    map: Spotfire.Dxp.Application.Visuals.Maps.MapChart,
    table: Spotfire.Dxp.Data.DataTable,
    axes: FeatureLayerAxes,
    marking: Spotfire.Dxp.Data.DataMarkingSelection | null,
    options?: FeatureLayerOptions,
): Spotfire.Dxp.Application.Visuals.Maps.FeatureLayerVisualization {
    const out = OutParam.create(FeatureLayerVisualization);
    // See addMarkerLayer above: capture both the MapChartDataLayer return
    // value (carries Projection) and the FeatureLayerVisualization
    // out-param (carries the axis / marking / geocoding slots).
    const dataLayer = map.Layers.AddNewFeatureLayer(table, out.out);
    const layer = out.value!;
    if (options?.geocodingTable !== undefined) {
        layer.GeocodingTableReferences.Add(options.geocodingTable);
    }
    layer.GeometryByAxis.Expression = axes.geometryBy;
    if (axes.color !== undefined) {
        layer.ColorAxis.Expression = axes.color;
    }
    if (options?.whereClause !== undefined) {
        layer.Data.WhereClauseExpression = options.whereClause;
    }
    // Mirror the chart's Projection.None down to the layer — see the
    // identical block in `addMarkerLayer` above for the rationale (the
    // property is defined on MapChartLayer, not on LayerVisualization,
    // so it must be set on dataLayer rather than on layer).
    if (map.Projection === Projection.None) {
        dataLayer.Projection = Projection.None;
    }
    layer.Data.MarkingReference = marking;
    return layer;
}

/**
 * Seed a TablePlot's columns from an explicit, ordered column-name list.
 *
 * `Visuals.AddNew(TablePlot)` returns a plot whose `TableColumns` collection
 * is EMPTY and — unlike most visuals — it does not self-configure from the
 * bound table, so binding `Data.DataTableReference` alone renders a blank
 * grid that reads as "no data matched" rather than "never configured".
 * This helper makes the correct form the shortest form: it clears any
 * defaults and adds each named column in list order (list order is the
 * displayed order). `getColumnByName` throws with the available column
 * names on a miss, so a typo in the TDD's column list surfaces immediately
 * instead of silently dropping a column.
 *
 * Use `tablePlot.AutoConfigure()` instead only when the TDD genuinely says
 * "show all columns". `AutoAddNewColumns = true` is NOT a substitute — it
 * governs only columns appended to the table after the flag is set.
 * Lint rule `W030` accepts this helper, an explicit `TableColumns.Add` /
 * `AddRange` call, or `AutoConfigure()` as the column seed.
 */
export function configureTablePlotColumns(
    tablePlot: Spotfire.Dxp.Application.Visuals.TablePlot,
    table: Spotfire.Dxp.Data.DataTable,
    columnNames: readonly string[],
): void {
    tablePlot.TableColumns.Clear();
    for (const name of columnNames) {
        tablePlot.TableColumns.Add(getColumnByName(table, name));
    }
}

