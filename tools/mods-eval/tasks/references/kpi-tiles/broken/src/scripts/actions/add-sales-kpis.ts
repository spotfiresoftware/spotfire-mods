import { KpiChart } from "spotfire/dxp/application/visuals";
import { LimitingMarkingsEmptyBehavior } from "spotfire/dxp/data";

interface AddSalesKpisResult {
    title: string;
    kpis: string[];
}

/** Adds a KPI chart with one KPI for total Sales and one for total Quantity, following the marking. */
function addSalesKpis({ document, dataTable }: AddSalesKpisParameters) {
    const page = document.ActivePageReference;
    if (!page) {
        return { error: "The analysis has no active page. Add a page and run the script again." };
    }
    const sales = dataTable.Columns.Item.get("Sales");
    const quantity = dataTable.Columns.Item.get("Quantity");
    if (!sales || !quantity) {
        return { error: `The table ${dataTable.Name} needs a Sales and a Quantity column.` };
    }

    const chart = page.Visuals.AddNew(KpiChart);
    chart.Title = "Sales KPIs";
    chart.Data.DataTableReference = dataTable;
    chart.AutoConfigure();
    chart.Data.Filterings.Add(document.Data.Markings.DefaultMarkingReference);
    chart.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowAll;

    const totalSales = chart.KpiCollection.AddNew();
    totalSales.Title = "Total sales";
    totalSales.Visualization.YAxis.Expression = `Sum(${sales.NameEscapedForExpression})`;

    const unitsSold = chart.KpiCollection.AddNew();
    unitsSold.Title = "Units sold";
    unitsSold.Visualization.YAxis.Expression = `Sum(${quantity.NameEscapedForExpression})`;

    return { title: chart.Title, kpis: Array.from(chart.KpiCollection, (c) => c.Title) };
}

RegisterEntryPoint<AddSalesKpisParameters, AddSalesKpisResult>(addSalesKpis);
