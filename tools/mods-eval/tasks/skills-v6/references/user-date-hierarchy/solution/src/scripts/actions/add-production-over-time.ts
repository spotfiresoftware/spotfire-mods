import { Document, Page } from "spotfire/dxp/application";
import { LineChart } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable } from "spotfire/dxp/data";

const PAGE = "Production over time";

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** The page with this title, emptied, or a new one: asking again rebuilds the chart instead of adding another. */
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

/**
 * A line chart of total production over time whose time axis is a date hierarchy, year > quarter > month, that the
 * user can drill with the axis' hierarchy slider. It opens on months: the last argument of BinByDateTime is the level
 * the axis shows (0 year, 1 quarter, 2 month).
 */
export function addProductionOverTime({ document, productionTable, dateColumn, volumeColumn }: AddProductionOverTimeParameters) {
    const date = (dateColumn ?? "").trim();
    const volume = (volumeColumn ?? "").trim();
    if (!date || !volume) {
        return { error: "Name the date column and the volume column of the table." };
    }
    const missing = [date, volume].filter((c) => !column(productionTable, c));
    if (missing.length > 0) {
        return { error: `${productionTable.Name} has no column ${missing.join(", ")}.` };
    }
    const target = page(document, PAGE);
    const chart = target.Visuals.AddNew(LineChart);
    chart.Data.DataTableReference = productionTable;
    chart.Title = "Production over time";
    chart.XAxis.Expression = `<BinByDateTime([${date}],"Year.Quarter.Month",2)>`;
    chart.YAxis.Expression = `Sum([${volume}])`;
    document.ActivePageReference = target;
    return { page: PAGE, timeAxis: chart.XAxis.Expression, values: chart.YAxis.Expression, levels: ["Year", "Quarter", "Month"], opensOn: "Month" };
}

RegisterEntryPoint(addProductionOverTime);
