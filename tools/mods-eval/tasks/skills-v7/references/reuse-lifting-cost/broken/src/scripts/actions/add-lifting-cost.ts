import { Document, Page } from "spotfire/dxp/application";
import { BarChart } from "spotfire/dxp/application/visuals";
import { DataTable } from "spotfire/dxp/data";

const PAGE = "Lifting cost";

function page(document: Document, title: string): Page {
    const existing = Array.from(document.Pages).find((p) => p.Title === title);
    if (!existing) {
        return document.Pages.AddNew(title);
    }
    for (const visual of Array.from(existing.Visuals)) {
        existing.Visuals.Remove(visual);
    }
    return existing;
}

/** The broken control: right chart, but the columns are the open analysis' names, written into the script. */
export function addLiftingCost({ document, dataTable }: AddLiftingCostParameters) {
    const table: DataTable = dataTable;
    const target = page(document, PAGE);
    const chart = target.Visuals.AddNew(BarChart);
    chart.Data.DataTableReference = table;
    chart.Title = "Lifting cost per asset";
    chart.XAxis.Expression = "<[asset_id]>";
    chart.YAxis.Expression = "Sum([opex_usd]) / Sum([volume_boe]) as [Lifting cost]";
    chart.SortedBars = true;
    document.ActivePageReference = target;
    return { page: PAGE, values: chart.YAxis.Expression };
}

RegisterEntryPoint(addLiftingCost);
