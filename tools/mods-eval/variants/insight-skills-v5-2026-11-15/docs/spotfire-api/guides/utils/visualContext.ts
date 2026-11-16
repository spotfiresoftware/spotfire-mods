/**
 * Reading a visualization's configuration and table, and copying it to another visualization.
 * Split from the toolkit's single visualization helper file; copy only the files you use.
 */
const { VisualTypeIdentifiers, ScatterPlot, LineChart, BarChart, CombinationChart, BoxPlot, WaterfallChart, HeatMap, ScatterPlot3D, PieChart, Treemap, ParallelCoordinatePlot, KpiChart } = Spotfire.Dxp.Application.Visuals;
const { ProbitPlot } = Spotfire.Dxp.Application.Visuals.Distributions;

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
