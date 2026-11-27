import { Document, Page } from "spotfire/dxp/application";
import { HeatMap } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable } from "spotfire/dxp/data";

const PAGE = "Production heat map";

/** A column reference for an expression; a ] in the name is doubled. */
function ref(name: string): string {
    return `[${name.replace(/]/g, "]]")}]`;
}

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** The page with this title, emptied, or a new one: asking again rebuilds the heat map instead of adding another. */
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
 * A heat map of production: one row per entity, one column per calendar month in date order (the year and month of
 * the date, so the same month of two years stays apart), each cell the entity's production in that month. A month
 * without a value stays an empty cell, so gaps and shut-ins stand out.
 */
export function addProductionHeatmap({ document, dataTable, entityColumn, dateColumn, volumeColumn }: AddProductionHeatmapParameters) {
    const names = { entityColumn, dateColumn, volumeColumn };
    const missing = Object.entries(names).filter(([, name]) => !name || !column(dataTable, name));
    if (missing.length > 0) {
        return {
            error: `${dataTable.Name} has no column ${missing.map(([role, name]) => `${name || "(none)"} (${role})`).join(", ")}. Run Describe table and pass its column names.`
        };
    }
    const target = page(document, PAGE);
    const heatMap = target.Visuals.AddNew(HeatMap);
    heatMap.Data.DataTableReference = dataTable;
    heatMap.Title = `Production by ${entityColumn} and month`;
    heatMap.XAxis.Expression = `<BinByDateTime(${ref(dateColumn)},"Year.Month",1)>`;
    heatMap.YAxis.Expression = `<${ref(entityColumn)}>`;
    heatMap.MeasureAxis.Expression = `Sum(${ref(volumeColumn)})`;
    document.ActivePageReference = target;
    return {
        page: PAGE,
        rows: heatMap.YAxis.Expression,
        columns: heatMap.XAxis.Expression,
        cells: heatMap.MeasureAxis.Expression
    };
}

RegisterEntryPoint(addProductionHeatmap);
