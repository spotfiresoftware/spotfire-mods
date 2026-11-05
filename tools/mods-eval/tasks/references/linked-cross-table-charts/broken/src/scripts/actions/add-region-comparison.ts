import { BarChart } from "spotfire/dxp/application/visuals";

interface AddRegionComparisonResult {
    page: string;
    visualizations: string[];
}

/** Adds a page comparing Sales and Target per Region, with marking linked across the two tables. */
function addRegionComparison({ document, sales, targets }: AddRegionComparisonParameters) {
    const salesRegion = sales.Columns.Item.get("Region");
    const salesValue = sales.Columns.Item.get("Sales");
    const targetsRegion = targets.Columns.Item.get("Region");
    const targetValue = targets.Columns.Item.get("Target");
    if (!salesRegion || !salesValue || !targetsRegion || !targetValue) {
        return { error: "The sales table needs Region and Sales columns, and the targets table Region and Target columns." };
    }

    const page = document.Pages.AddNew("Sales vs. target");
    const marking = document.Data.Markings.DefaultMarkingReference;
    const charts = [
        { title: "Sales by region", table: sales, region: salesRegion, value: salesValue },
        { title: "Target by region", table: targets, region: targetsRegion, value: targetValue }
    ].map(({ title, table, region, value }) => {
        const chart = page.Visuals.AddNew(BarChart);
        chart.Title = title;
        chart.Data.DataTableReference = table;
        chart.AutoConfigure();
        chart.XAxis.Expression = `<${region.NameEscapedForExpression}>`;
        chart.YAxis.Expression = `Sum(${value.NameEscapedForExpression})`;
        chart.Data.MarkingReference = marking;
        return chart;
    });

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: charts.map((c) => c.Title) };
}

RegisterEntryPoint<AddRegionComparisonParameters, AddRegionComparisonResult>(addRegionComparison);
