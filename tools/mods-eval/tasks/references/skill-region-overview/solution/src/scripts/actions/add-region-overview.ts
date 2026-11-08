import { Document } from "spotfire/dxp/application";
import { BarChart, LineChart } from "spotfire/dxp/application/visuals";
import { DataMarkingSelection, LimitingMarkingsEmptyBehavior } from "spotfire/dxp/data";

interface AddRegionOverviewResult {
    page: string;
    visualizations: string[];
}

const PAGE_TITLE = "Region overview";
const COLUMNS = ["Region", "OrderDate", "Sales"];

/** Returns the marking with this name, creating it only when it does not exist, so the script can run again. */
function ensureMarking(document: Document, name: string): DataMarkingSelection {
    const existing = OutParam.create(DataMarkingSelection);
    if (document.Data.Markings.TryGetValue(name, existing.out)) {
        return existing.value;
    }
    return document.Data.Markings.Add(name);
}

/**
 * Adds the Region overview page: total sales by region, and monthly sales of the regions marked in the bar chart.
 * One transaction, so the user undoes the whole page in one step; running it again rebuilds the same page.
 */
function addRegionOverview({ document, dataTable }: AddRegionOverviewParameters) {
    const missing = COLUMNS.filter((name) => !dataTable.Columns.Contains(name));
    if (missing.length > 0) {
        return { error: `The table ${dataTable.Name} has no column(s) ${missing.join(", ")}.` };
    }

    // Running it again replaces the page rather than adding a second one.
    for (const existing of Array.from(document.Pages)) {
        if (existing.Title === PAGE_TITLE) {
            document.Pages.Remove(existing);
        }
    }
    const page = document.Pages.AddNew(PAGE_TITLE);
    const marking = ensureMarking(document, "Region overview regions");

    const bars = page.Visuals.AddNew(BarChart);
    bars.Title = "Sales by region";
    bars.Data.DataTableReference = dataTable;
    bars.AutoConfigure();
    bars.XAxis.Expression = "<[Region]>";
    bars.YAxis.Expression = "Sum([Sales])";
    bars.Data.MarkingReference = marking;

    // Limited by the bar chart's marking, with a marking of its own: a marking in Filterings cannot also be marked in.
    const line = page.Visuals.AddNew(LineChart);
    line.Title = "Monthly sales of the marked regions";
    line.Data.DataTableReference = dataTable;
    line.AutoConfigure();
    line.XAxis.Expression = "<BinByDateTime([OrderDate],\"Year.Month\",1)>";
    line.YAxis.Expression = "Sum([Sales])";
    line.Data.Filterings.Add(marking);
    line.Data.MarkingReference = ensureMarking(document, "Region overview months");
    line.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage;
    line.Data.LimitingMarkingsEmptyMessage = `Mark one or more regions in "${bars.Title}" to see their monthly sales.`;

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: [bars.Title, line.Title] };
}

RegisterEntryPoint<AddRegionOverviewParameters, AddRegionOverviewResult>(addRegionOverview);
