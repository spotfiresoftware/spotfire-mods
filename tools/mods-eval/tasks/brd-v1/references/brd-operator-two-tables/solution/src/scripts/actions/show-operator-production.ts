import { Document, Page } from "spotfire/dxp/application";
import { TablePlot } from "spotfire/dxp/application/visuals";
import { writeDisplayTable } from "../../utils/displayTable";
import { operatorYear } from "../../utils/operatorYear";

const PAGE = "Operator production";
const TABLE = "Operator production (by year)";

/** The page with this title, emptied, or a new one: asking again rebuilds the table instead of adding another. */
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
 * Shows the operators' production, operating cost and share of production for one fiscal year as a table on the
 * Operator production page. The figures are computed again here from the user's tables, with the same roles as the
 * read-only script, and written to the mod's own table, whose data is replaced when the user asks again (another year).
 */
function showOperatorProduction(args: ShowOperatorProductionParameters) {
    const { document } = args;
    const result = operatorYear(args);
    if ("error" in result) {
        return result;
    }
    const table = writeDisplayTable(
        document,
        TABLE,
        [
            { name: "Operator", type: "String" },
            { name: "Fiscal year", type: "Integer" },
            { name: "Assets", type: "Integer" },
            { name: "Production (boe)", type: "Real" },
            { name: "Operating cost", type: "Real" },
            { name: "Share of production (%)", type: "Real" }
        ],
        result.operators.map((o) => [o.operator, result.fiscalYear, o.assets, o.production, o.operatingCost, o.sharePct])
    );
    const target = page(document, PAGE);
    const plot = target.Visuals.AddNew(TablePlot);
    plot.Data.DataTableReference = table;
    plot.Title = `Production and operating cost per operator, fiscal ${result.fiscalYear} (${result.period.from} to ${result.period.to})`;
    plot.TableColumns.Clear();
    for (const column of Array.from(table.Columns)) {
        plot.TableColumns.Add(column);
    }
    document.ActivePageReference = target;
    return { page: PAGE, table: TABLE, fiscalYear: result.fiscalYear, period: result.period, operators: result.operators.length };
}

RegisterEntryPoint(showOperatorProduction);
