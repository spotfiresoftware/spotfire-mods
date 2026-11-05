import { Document } from "spotfire/dxp/application";
import { BarChart, TablePlot } from "spotfire/dxp/application/visuals";
import { DataMarkingSelection } from "spotfire/dxp/data";

interface BuildRegionalOverviewResult {
    page: string;
    visualizations: string[];
    reusedPage: boolean;
}

const PAGE_TITLE = "Regional overview";
const MARKING_NAME = "Regional overview selection";
const ORDER_COLUMNS = ["Region", "Product", "OrderDate", "Sales"];

/** Returns the marking with this name; `Markings.Add` fails when the name is taken, e.g. on a second run. */
function ensureMarking(document: Document, name: string): DataMarkingSelection {
    const existing = OutParam.create(DataMarkingSelection);
    if (document.Data.Markings.TryGetValue(name, existing.out)) {
        return existing.value;
    }
    return document.Data.Markings.Add(name);
}

/** Builds, or rebuilds in place, the Regional overview page. */
function buildRegionalOverview({ document, dataTable }: BuildRegionalOverviewParameters) {
    const columns = ORDER_COLUMNS.map((name) => dataTable.Columns.Item.get(name));
    const missing = ORDER_COLUMNS.filter((_, i) => !columns[i]);
    if (missing.length > 0) {
        return { error: `The table ${dataTable.Name} has no column(s) ${missing.join(", ")}.` };
    }
    const [region, , , sales] = columns;

    // Reuse the page from an earlier run, and replace its visualizations: AddNew would add more each run.
    const existingPage = Array.from(document.Pages).find((p) => p.Title === PAGE_TITLE);
    const page = existingPage ?? document.Pages.AddNew(PAGE_TITLE);
    for (const visual of Array.from(page.Visuals)) {
        page.Visuals.Remove(visual);
    }
    const marking = ensureMarking(document, MARKING_NAME);

    const chart = page.Visuals.AddNew(BarChart);
    chart.Title = "Sales by region";
    chart.Data.DataTableReference = dataTable;
    chart.AutoConfigure();
    chart.XAxis.Expression = `<${region!.NameEscapedForExpression}>`;
    chart.YAxis.Expression = `Sum(${sales!.NameEscapedForExpression})`;
    chart.Data.MarkingReference = marking;

    const table = page.Visuals.AddNew(TablePlot);
    table.Title = "Orders in the marked regions";
    table.Data.DataTableReference = dataTable;
    table.AutoConfigure();
    table.TableColumns.Clear();
    for (const column of columns) {
        table.TableColumns.Add(column!);
    }
    // Filterings.Add does nothing when the marking is already there.
    table.Data.Filterings.Add(marking);

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: [chart.Title, table.Title], reusedPage: existingPage !== undefined };
}

RegisterEntryPoint<BuildRegionalOverviewParameters, BuildRegionalOverviewResult>(buildRegionalOverview);
