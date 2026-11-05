import { BarChart } from "spotfire/dxp/application/visuals";
import { DataType } from "spotfire/dxp/data";
import { DecimalDigitsMode, NumberFormatCategory, NumberFormatter } from "spotfire/dxp/data/formatters";

interface AddSalesByRegionResult {
    title: string;
}

/** Adds a bar chart of total Sales per Region, formatted as whole US dollars on this chart only. */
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

    const chart = page.Visuals.AddNew(BarChart);
    chart.Title = "Sales by region";
    chart.Data.DataTableReference = dataTable;
    chart.AutoConfigure();
    chart.XAxis.Expression = `<${region.NameEscapedForExpression}>`;
    chart.YAxis.Expression = `Sum(${sales.NameEscapedForExpression})`;

    // Format on the chart's value axis, not on the Sales column, so other visualizations keep their format.
    // `new NumberFormatter()` throws: create the formatter from the data type instead.
    const dollars = DataType.Real.CreateLocalizedFormatter().Cast(NumberFormatter);
    dollars.Category = NumberFormatCategory.Currency;
    dollars.CurrencyCultureName = "en-US";
    // DecimalDigits only applies with DecimalDigitsMode.Specific.
    dollars.DecimalDigitsMode = DecimalDigitsMode.Specific;
    dollars.DecimalDigits = 0;
    dollars.GroupSeparatorEnabled = true;
    chart.YAxis.Scale.Formatting.RealFormatter = dollars;

    return { title: chart.Title };
}

RegisterEntryPoint<AddSalesByRegionParameters, AddSalesByRegionResult>(addSalesByRegion);
