import { KpiChart } from "spotfire/dxp/application/visuals";
import { LimitingMarkingsEmptyBehavior } from "spotfire/dxp/data";

interface AddSalesKpisResult {
    title: string;
    kpis: string[];
}

/** Adds a KPI chart with one KPI for total Sales and one for total Quantity. */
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
    // A KPI chart is a container: each KPI is its own visualization with its own data and axes,
    // so the chart's own Data and AutoConfigure are not used.
    chart.KpiCollection.Clear();
    const marking = document.Data.Markings.DefaultMarkingReference;
    const kpis = [
        { title: "Total sales", expression: `Sum(${sales.NameEscapedForExpression}) as [Total sales]` },
        { title: "Units sold", expression: `Sum(${quantity.NameEscapedForExpression}) as [Units sold]` }
    ];
    for (const { title, expression } of kpis) {
        const content = chart.KpiCollection.AddNew();
        content.Title = title;
        const kpi = content.Visualization;
        kpi.Data.DataTableReference = dataTable;
        kpi.YAxis.Expression = expression;
        // One tile per KPI and no sparkline over time. A new KPI's tile axis is already "<>" (no tiles);
        // TileAxis.Expression = "" is refused as "Continuous expression not allowed".
        kpi.ShowSparkline = false;
        // Limit each KPI to the marked rows, and show all rows while nothing is marked. The chart's own
        // Data only exposes the active KPI's, so this is set on every KPI.
        kpi.Data.Filterings.Add(marking);
        kpi.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowAll;
    }

    return { title: chart.Title, kpis: Array.from(chart.KpiCollection, (c) => c.Title) };
}

RegisterEntryPoint<AddSalesKpisParameters, AddSalesKpisResult>(addSalesKpis);
