import { Document } from "spotfire/dxp/application";
import { BarChart } from "spotfire/dxp/application/visuals";
import { DataMarkingSelection } from "spotfire/dxp/data";

interface AddRegionComparisonResult {
    page: string;
    visualizations: string[];
    relationAdded: boolean;
}

const MARKING_NAME = "Sales vs. target";

/** Returns the marking with this name, creating it only when it does not exist, so the script can run again. */
function ensureMarking(document: Document, name: string): DataMarkingSelection {
    const existing = OutParam.create(DataMarkingSelection);
    if (document.Data.Markings.TryGetValue(name, existing.out)) {
        return existing.value;
    }
    return document.Data.Markings.Add(name);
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

    // Marking only reaches another table through a relation. Add it once: a second run finds it.
    let relationAdded = false;
    if (!document.Data.Relations.FindRelation(sales, targets)) {
        document.Data.Relations.Add(
            sales,
            targets,
            `${sales.NameEscapedForExpression}.${salesRegion.NameEscapedForExpression} = ` +
                `${targets.NameEscapedForExpression}.${targetsRegion.NameEscapedForExpression}`
        );
        relationAdded = true;
    }

    const page = document.Pages.AddNew("Sales vs. target");
    const marking = ensureMarking(document, MARKING_NAME);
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
        // Both charts read and write the same marking.
        chart.Data.MarkingReference = marking;
        return chart;
    });

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: charts.map((c) => c.Title), relationAdded };
}

RegisterEntryPoint<AddRegionComparisonParameters, AddRegionComparisonResult>(addRegionComparison);
