import { Document, Page } from "spotfire/dxp/application";
import { HeatMap } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable } from "spotfire/dxp/data";

const PAGE = "Production heat map";

function ref(name: string): string {
    return `[${name.replace(/]/g, "]]")}]`;
}

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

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
 * The broken control: reusable, but its columns are the month of the year only, so January of every year lands in
 * one cell, summed: twelve columns for five years of data.
 */
export function addProductionHeatmap({ document, dataTable, entityColumn, dateColumn, volumeColumn }: AddProductionHeatmapParameters) {
    const missing = [entityColumn, dateColumn, volumeColumn].filter((name) => !name || !column(dataTable, name));
    if (missing.length > 0) {
        return { error: `${dataTable.Name} has no column ${missing.join(", ")}.` };
    }
    const target = page(document, PAGE);
    const heatMap = target.Visuals.AddNew(HeatMap);
    heatMap.Data.DataTableReference = dataTable;
    heatMap.Title = `Production by ${entityColumn} and month`;
    heatMap.XAxis.Expression = `<Month(${ref(dateColumn)})>`;
    heatMap.YAxis.Expression = `<${ref(entityColumn)}>`;
    heatMap.MeasureAxis.Expression = `Sum(${ref(volumeColumn)})`;
    document.ActivePageReference = target;
    return { page: PAGE, columns: heatMap.XAxis.Expression };
}

RegisterEntryPoint(addProductionHeatmap);
