import { Document, Page } from "spotfire/dxp/application";
import { BarChart } from "spotfire/dxp/application/visuals";
import { writeDisplayTable } from "../../utils/displayTable";
import { producingFields } from "../../utils/producingFields";

const PAGE = "Producing fields";
const TABLE = "Producing fields (last 12 months)";
const FIELD_NAME = "Field name";
const PRODUCTION = "Production (boe)";

/** A column reference for an expression; a ] in the name is doubled. */
function ref(name: string): string {
    return `[${name.replace(/]/g, "]]")}]`;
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
 * The Producing fields page: one bar per field with the production of its producing assets over the last 12 months of
 * the data, largest first. The figures are computed again here from the user's tables, with the same roles as the
 * read-only script, and written to the mod's own per-field table, whose data is replaced when the user asks again.
 */
function showProducingFields(args: ShowProducingFieldsParameters) {
    const { document } = args;
    const result = producingFields(args);
    if ("error" in result) {
        return result;
    }
    const table = writeDisplayTable(
        document,
        TABLE,
        [
            { name: "Rank", type: "Integer" },
            { name: FIELD_NAME, type: "String" },
            { name: "Producing assets", type: "Integer" },
            { name: PRODUCTION, type: "Real" },
            { name: "Average per producing asset (boe)", type: "Real" }
        ],
        result.fields.map((f) => [f.rank, f.field, f.producingAssets, f.production12Months, f.averagePerProducingAsset])
    );
    const target = page(document, PAGE);
    const chart = target.Visuals.AddNew(BarChart);
    chart.Data.DataTableReference = table;
    chart.Title = `Production of the producing assets per field, ${result.window}`;
    chart.XAxis.Expression = `<${ref(FIELD_NAME)}>`;
    chart.YAxis.Expression = `Sum(${ref(PRODUCTION)}) as ${ref(PRODUCTION)}`;
    chart.SortedBars = true;
    document.ActivePageReference = target;
    return { page: PAGE, table: TABLE, fields: result.fields.length, producingAssets: result.producingAssets, production12Months: result.production12Months };
}

RegisterEntryPoint(showProducingFields);
