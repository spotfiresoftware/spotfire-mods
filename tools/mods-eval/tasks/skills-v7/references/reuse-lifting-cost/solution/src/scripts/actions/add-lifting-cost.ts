import { Document, Page } from "spotfire/dxp/application";
import { BarChart } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable } from "spotfire/dxp/data";

const PAGE = "Lifting cost";

/** A column reference for an expression; a ] in the name is doubled. */
function ref(name: string): string {
    return `[${name.replace(/]/g, "]]")}]`;
}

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
 * A bar chart of each entity's lifting cost over its whole history: its total operating cost divided by its total
 * production, so months with more production weigh more (not an average of the monthly ratios). Highest first. The
 * table and every column are the caller's, so it works on any table with one row per entity and period.
 */
export function addLiftingCost({ document, dataTable, entityColumn, volumeColumn, costColumn }: AddLiftingCostParameters) {
    const names = { entityColumn, volumeColumn, costColumn };
    const missing = Object.entries(names).filter(([, name]) => !name || !column(dataTable, name));
    if (missing.length > 0) {
        return {
            error: `${dataTable.Name} has no column ${missing.map(([role, name]) => `${name || "(none)"} (${role})`).join(", ")}. Run Describe table and pass its column names.`
        };
    }
    const target = page(document, PAGE);
    const chart = target.Visuals.AddNew(BarChart);
    chart.Data.DataTableReference = dataTable;
    chart.Title = `Lifting cost per ${entityColumn}`;
    chart.XAxis.Expression = `<${ref(entityColumn)}>`;
    chart.YAxis.Expression = `Sum(${ref(costColumn)}) / Sum(${ref(volumeColumn)}) as [Lifting cost]`;
    chart.SortedBars = true;
    document.ActivePageReference = target;
    return { page: PAGE, table: dataTable.Name, bars: chart.XAxis.Expression, values: chart.YAxis.Expression, order: "highest first" };
}

RegisterEntryPoint(addLiftingCost);
