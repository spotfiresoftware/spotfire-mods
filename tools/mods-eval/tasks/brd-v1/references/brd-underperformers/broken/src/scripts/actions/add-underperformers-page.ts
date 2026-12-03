import { findUnderperformers } from "../../utils/underperformers";
import { addTablePlot, emptiedPage, writeTable } from "../../utils/tablePage";

const PAGE = "Underperforming assets";
const TABLE = "Underperforming assets (production meeting)";

/**
 * Adds (or refreshes) the Underperforming assets page: a table with one row per underperforming asset, its recent and
 * baseline average monthly production and its shortfall. Asking again replaces the table's rows; it never adds a
 * second page, table or visualization.
 */
function addUnderperformersPage(input: AddUnderperformersPageParameters) {
    const found = findUnderperformers(input);
    if ("error" in found) {
        return found;
    }
    const { document } = input;
    const table = writeTable(
        document,
        TABLE,
        [
            { name: "Asset", type: "text" },
            { name: `Average, last ${found.recent.months} months`, type: "number" },
            { name: `Average, ${found.baseline.months} months before`, type: "number" },
            { name: "Shortfall %", type: "number" }
        ],
        found.underperforming.map((u) => [u.asset, u.recentAverage, u.baselineAverage, u.shortfallPercent])
    );
    const page = emptiedPage(document, PAGE);
    const plot = addTablePlot(page, table, `Underperforming assets, ${found.recent.from} to ${found.recent.to} against ${found.baseline.from} to ${found.baseline.to}`);
    document.ActivePageReference = page;
    return { page: PAGE, table: table.Name, visualization: plot.Title, rows: found.underperforming.length };
}

RegisterEntryPoint(addUnderperformersPage);
