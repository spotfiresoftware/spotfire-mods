---
name: "visualizations/reading-a-visualizations-configuration"
title: "Reading a visualization's configuration"
version: "1.0.0"
---

## Reading a visualization's configuration

Use this in a read-only script that must check a chart's settings: its data table, axis expressions, color-by, trellis and data filter (where clause). Cast the visual to its type, then read the settings. The same function is in [`utils/visualContext.ts`](../utils/visualContext.ts) as `extractVisualConfig`.

The `switch (visual.TypeId)` + `visual.As(T)` shape is a constraint, not a style: `visual instanceof ScatterPlot` throws `TypeError: Function has non-object prototype 'undefined' in instanceof check` because `Spotfire.Dxp.*` classes are type tokens over .NET document nodes. See [Document nodes are wrappers](../general/document-nodes-are-wrappers.md).

```typescript
const { VisualTypeIdentifiers, ScatterPlot, LineChart, BarChart, CombinationChart, BoxPlot, WaterfallChart, HeatMap, ScatterPlot3D, PieChart, Treemap, ParallelCoordinatePlot } = Spotfire.Dxp.Application.Visuals;
const { ProbitPlot } = Spotfire.Dxp.Application.Visuals.Distributions;

interface VisualConfig {
    tableName: string;
    xAxisExpression: string | null;
    yAxisExpression: string | null;
    colorByExpression: string | null;
    trellisExpression: string | null;
    whereClauseExpression: string | null;
    chartType: string;
}

function extractVisualConfig(visual: Spotfire.Dxp.Application.Visual): VisualConfig | null {
    // Cast to specific visualization type to extract axis expressions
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
                colorByExpression: null,  // HeatMap uses ColorCategory, not ColorAxis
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
                xAxisExpression: null,  // PieChart has no X axis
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
                xAxisExpression: null,  // ParallelCoordinatePlot uses Columns, not X/Y axes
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
```
