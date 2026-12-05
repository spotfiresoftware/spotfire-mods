import { fieldMargin } from "../../utils/fieldMargin";
import { addTablePlot, emptiedPage, writeTable } from "../../utils/tablePage";

const PAGE = "Field margin";
const TABLE = "Field margin (last 12 months)";

/**
 * Adds (or refreshes) the Field margin page: a table with one row per field, best margin first, with its revenue at the
 * budget price, operating cost and margin over the last 12 months of the data. Asking again replaces the table's rows;
 * it never adds a second page, table or visualization.
 */
function showFieldMargin(input: ShowFieldMarginParameters) {
    const result = fieldMargin(input);
    if ("error" in result) {
        return result;
    }
    const { document } = input;
    const table = writeTable(
        document,
        TABLE,
        [
            { name: "Rank", type: "number" },
            { name: "Field name", type: "text" },
            { name: "Revenue at budget price ($)", type: "number" },
            { name: "Operating cost ($)", type: "number" },
            { name: "Margin ($)", type: "number" },
            { name: "Margin (%)", type: "number" }
        ],
        result.fields.map((f) => [f.rank, f.field, f.revenueUsd, f.operatingCostUsd, f.marginUsd, f.marginPct ?? Number.NaN])
    );
    const page = emptiedPage(document, PAGE);
    const plot = addTablePlot(page, table, `Margin per field at the budget price, ${result.window}, best first`);
    document.ActivePageReference = page;
    return { page: PAGE, table: table.Name, visualization: plot.Title, rows: result.fields.length };
}

RegisterEntryPoint(showFieldMargin);
