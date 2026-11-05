import { BarChart, TablePlot } from "spotfire/dxp/application/visuals";

interface AddOrderDetailsResult {
    page: string;
    visualizations: string[];
}

const ORDER_COLUMNS = ["Region", "Product", "OrderDate", "Quantity", "Sales"];

/** Adds a page with a Sales-per-Region bar chart and a table of the orders in the regions marked in the chart. */
function addOrderDetails({ document, dataTable }: AddOrderDetailsParameters) {
    const columns = ORDER_COLUMNS.map((name) => dataTable.Columns.Item.get(name));
    const missing = ORDER_COLUMNS.filter((_, i) => !columns[i]);
    if (missing.length > 0) {
        return { error: `The table ${dataTable.Name} has no column(s) ${missing.join(", ")}.` };
    }
    const [region, , , , sales] = columns;

    const page = document.Pages.AddNew("Order details");
    const marking = document.Data.Markings.DefaultMarkingReference;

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
    table.Data.Filterings.Add(marking);
    table.Data.MarkingReference = marking;

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: [chart.Title, table.Title] };
}

RegisterEntryPoint<AddOrderDetailsParameters, AddOrderDetailsResult>(addOrderDetails);
