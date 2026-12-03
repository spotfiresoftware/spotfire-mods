import { Document, Page } from "spotfire/dxp/application";
import { BarChart } from "spotfire/dxp/application/visuals";
import { writeDisplayTable } from "../../utils/displayTable";
import { fieldDecline } from "../../utils/fieldDecline";

const PAGE = "Field decline";
const TABLE = "Field decline (last 12 months)";
const FIELD_NAME = "Field name";
const DECLINE = "Decline (%)";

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
 * The Field decline page: one bar per field with its decline over the last 12 months of the data, steepest first. The
 * figures are computed again here from the user's tables, with the same roles as the read-only script, and written to
 * the mod's own per-field table, whose data is replaced when the user asks again.
 */
function showFieldDecline(args: ShowFieldDeclineParameters) {
    const { document } = args;
    const result = fieldDecline(args);
    if ("error" in result) {
        return result;
    }
    const table = writeDisplayTable(
        document,
        TABLE,
        [
            { name: "Rank", type: "Integer" },
            { name: FIELD_NAME, type: "String" },
            { name: "Assets", type: "Integer" },
            { name: "Previous 12 months (boe)", type: "Real" },
            { name: "Last 12 months (boe)", type: "Real" },
            { name: DECLINE, type: "Real" }
        ],
        result.fields.map((f) => [f.rank, f.field, f.assets, f.previous12Production, f.last12Production, f.declinePct])
    );
    const target = page(document, PAGE);
    const chart = target.Visuals.AddNew(BarChart);
    chart.Data.DataTableReference = table;
    chart.Title = `Production decline per field: ${result.lastWindow} against ${result.previousWindow}`;
    chart.XAxis.Expression = `<${ref(FIELD_NAME)}>`;
    chart.YAxis.Expression = `Sum(${ref(DECLINE)}) as ${ref(DECLINE)}`;
    chart.SortedBars = true;
    document.ActivePageReference = target;
    return { page: PAGE, table: TABLE, fields: result.fields.length, steepest: result.fields[0]?.field ?? null };
}

RegisterEntryPoint(showFieldDecline);
