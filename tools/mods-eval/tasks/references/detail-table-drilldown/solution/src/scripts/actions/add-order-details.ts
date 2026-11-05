import { Document } from "spotfire/dxp/application";
import { BarChart, TablePlot } from "spotfire/dxp/application/visuals";
import { DataMarkingSelection, LimitingMarkingsEmptyBehavior } from "spotfire/dxp/data";

interface AddOrderDetailsResult {
    page: string;
    visualizations: string[];
}

const ORDER_COLUMNS = ["Region", "Product", "OrderDate", "Quantity", "Sales"];

/** Returns the marking with this name, creating it only when it does not exist, so the script can run again. */
function ensureMarking(document: Document, name: string): DataMarkingSelection {
    const existing = OutParam.create(DataMarkingSelection);
    if (document.Data.Markings.TryGetValue(name, existing.out)) {
        return existing.value;
    }
    return document.Data.Markings.Add(name);
}

/** Adds a page with a Sales-per-Region bar chart and a table of the orders in the regions marked in the chart. */
function addOrderDetails({ document, dataTable }: AddOrderDetailsParameters) {
    const columns = ORDER_COLUMNS.map((name) => dataTable.Columns.Item.get(name));
    const missing = ORDER_COLUMNS.filter((_, i) => !columns[i]);
    if (missing.length > 0) {
        return { error: `The table ${dataTable.Name} has no column(s) ${missing.join(", ")}.` };
    }
    const [region, , , , sales] = columns;

    const page = document.Pages.AddNew("Order details");

    // The source: the user marks regions here.
    const chart = page.Visuals.AddNew(BarChart);
    chart.Title = "Sales by region";
    chart.Data.DataTableReference = dataTable;
    chart.AutoConfigure();
    chart.XAxis.Expression = `<${region!.NameEscapedForExpression}>`;
    chart.YAxis.Expression = `Sum(${sales!.NameEscapedForExpression})`;
    const regionMarking = ensureMarking(document, "Order details regions");
    chart.Data.MarkingReference = regionMarking;

    // The detail: limited to the rows marked in the chart, with its own marking so marking orders
    // here does not change what the table shows (a marking in Filterings cannot also be marked in).
    const table = page.Visuals.AddNew(TablePlot);
    table.Title = "Orders in the marked regions";
    table.Data.DataTableReference = dataTable;
    table.AutoConfigure();
    table.TableColumns.Clear();
    for (const column of columns) {
        table.TableColumns.Add(column!);
    }
    table.Data.Filterings.Add(regionMarking);
    table.Data.MarkingReference = ensureMarking(document, "Order details orders");
    // The default, ShowEmpty, shows a blank table that looks like the script found no data.
    table.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage;
    table.Data.LimitingMarkingsEmptyMessage = `Mark one or more regions in "${chart.Title}" to see their orders here.`;

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: [chart.Title, table.Title] };
}

RegisterEntryPoint<AddOrderDetailsParameters, AddOrderDetailsResult>(addOrderDetails);
