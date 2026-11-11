import { BarChart, CategoryKey, StackMode } from "spotfire/dxp/application/visuals";
import { Color } from "system/drawing";

const PAGE = "Sales by year and region";
const COLORS: Record<string, [number, number, number]> = {
    East: [0, 0, 255],
    West: [255, 0, 0],
    North: [0, 128, 0],
    South: [255, 165, 0],
    Central: [128, 0, 128]
};

export function addYearComparison({ document, salesTable }: AddYearComparisonParameters) {
    for (const name of ["Region", "OrderDate", "Sales"]) {
        if (!salesTable.Columns.Contains(name)) return { error: `${salesTable.Name} has no column ${name}.` };
    }
    for (const p of Array.from(document.Pages)) {
        if (p.Title === PAGE) document.Pages.Remove(p);
    }
    const page = document.Pages.AddNew(PAGE);
    const chart = page.Visuals.AddNew(BarChart);
    chart.Title = "Sales by year, per region";
    chart.Data.DataTableReference = salesTable;
    chart.XAxis.Expression = '<BinByDateTime([OrderDate],"Year",0)>';
    chart.YAxis.Expression = "Sum([Sales])";
    chart.ColorAxis.Expression = "<[Region]>";
    chart.StackMode = StackMode.None;
    chart.ColorAxis.Coloring.Clear();
    for (const [region, [r, g, b]] of Object.entries(COLORS)) {
        chart.ColorAxis.Coloring.SetColorForCategory(new CategoryKey(region), Color.FromArgb(r, g, b));
    }
    document.ActivePageReference = page;
    return { page: page.Title, chart: chart.Title, colors: Object.keys(COLORS) };
}

RegisterEntryPoint(addYearComparison);
