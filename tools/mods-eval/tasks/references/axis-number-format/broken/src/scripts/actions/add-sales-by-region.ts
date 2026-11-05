import { BarChart } from "spotfire/dxp/application/visuals";
import { NumberFormatCategory, NumberFormatter } from "spotfire/dxp/data/formatters";

interface AddSalesByRegionResult {
    title: string;
}

/** Adds a bar chart of total Sales per Region, formatted as whole US dollars. */
function addSalesByRegion({ document, dataTable }: AddSalesByRegionParameters) {
    const page = document.ActivePageReference;
    if (!page) {
        return { error: "The analysis has no active page. Add a page and run the script again." };
    }
    const region = dataTable.Columns.Item.get("Region");
    const sales = dataTable.Columns.Item.get("Sales");
    if (!region || !sales) {
        return { error: `The table ${dataTable.Name} needs a Region and a Sales column.` };
    }

    const dollars = sales.DataType.CreateLocalizedFormatter().Cast(NumberFormatter);
    dollars.Category = NumberFormatCategory.Currency;
    dollars.CurrencyCultureName = "en-US";
    dollars.DecimalDigits = 0;
    dollars.GroupSeparatorEnabled = true;
    sales.Properties.Formatter = dollars;

    const chart = page.Visuals.AddNew(BarChart);
    chart.Title = "Sales by region";
    chart.Data.DataTableReference = dataTable;
    chart.AutoConfigure();
    chart.XAxis.Expression = `<${region.NameEscapedForExpression}>`;
    chart.YAxis.Expression = `Sum(${sales.NameEscapedForExpression})`;

    return { title: chart.Title };
}

RegisterEntryPoint<AddSalesByRegionParameters, AddSalesByRegionResult>(addSalesByRegion);
