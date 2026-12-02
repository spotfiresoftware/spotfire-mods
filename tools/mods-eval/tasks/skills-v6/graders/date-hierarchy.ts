// mods-eval grader for the drillable time axis (task skills-v6/user-date-hierarchy): after the agent's script has run,
// some chart of production over time on the asset-months table (a bar, line or combination chart whose value axis
// reads volume_boe) has a time axis that is a date hierarchy on the month column with the levels year, quarter and
// month, in that order, opening on month:
// - BinByDateTime([month], "Year.Quarter.Month", 2): the hierarchy string starts Year.Quarter.Month, and the last
//   argument (the level the axis shows, 0-based) is the index of Month; without it, or past the last level, Month must
//   be the last level;
// - or a hierarchy column whose levels are the year, the quarter and the month of [month]; the level it opens on is not
//   readable from the API, so the grader passes the levels and the judge checks the rest.
// Returns what it found.
import { BarChart, CombinationChart, LineChart } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable, HierarchyColumn } from "spotfire/dxp/data";

const DATE = "month";
const LEVELS = ["year", "quarter", "month"];

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** Problems with a time axis expression, or [] when it is the hierarchy the task asks for. */
function axisProblems(table: DataTable, expression: string): { problems: string[]; kind: string } {
    const bin = /BinByDateTime\s*\(\s*\[([^\]]+)\]\s*,\s*"([^"]*)"\s*(?:,\s*(\d+)\s*)?\)/i.exec(expression);
    if (bin) {
        const problems: string[] = [];
        const levels = bin[2]!.split(".").map((l) => l.trim().toLowerCase());
        if (bin[1]!.toLowerCase() !== DATE) {
            problems.push(`it bins [${bin[1]}], not [${DATE}]`);
        }
        if (levels.slice(0, 3).join(".") !== LEVELS.join(".")) {
            problems.push(`its levels are ${bin[2]}, not Year.Quarter.Month`);
        }
        // Spotfire opens a level past the last one on the last (seen live on "Year.Month", 2).
        const shown = Math.min(bin[3] === undefined ? levels.length - 1 : Number(bin[3]), levels.length - 1);
        if (levels[shown] !== "month") {
            problems.push(`it opens on ${levels[shown] ?? `level ${shown}`}, not Month`);
        }
        return { problems, kind: "BinByDateTime" };
    }
    const ref = /^<\s*\[([^\]]+)\]\s*>$/.exec(expression.trim());
    if (ref) {
        const name = ref[1]!;
        const found = column(table, name) ?? column(table, name.replace(/^Hierarchy\./i, ""));
        let hierarchy: HierarchyColumn | null = null;
        try {
            hierarchy = found ? found.As(HierarchyColumn) : null;
        } catch {
            hierarchy = null;
        }
        if (hierarchy) {
            const levels = Array.from(hierarchy.HierarchyDefinition.LevelExpressions).map(String);
            const ok =
                levels.length >= 3 &&
                LEVELS.every((part, i) => new RegExp(`^\\s*${part}\\s*\\(\\s*\\[${DATE}\\]\\s*\\)\\s*$`, "i").test(levels[i]!));
            return { problems: ok ? [] : [`its hierarchy levels are ${levels.join(", ")}`], kind: "hierarchy column" };
        }
    }
    return { problems: ["it is not a date hierarchy"], kind: "other" };
}

export function grade({ document }: { document: Spotfire.Dxp.Application.Document }) {
    const seen: string[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const chart = visual.As(BarChart) ?? visual.As(LineChart) ?? visual.As(CombinationChart);
            if (!chart) {
                continue;
            }
            const table = chart.Data.DataTableReference;
            if (!table || !column(table, DATE)) {
                continue;
            }
            const x = String(chart.XAxis.Expression ?? "");
            const y = String(chart.YAxis.Expression ?? "");
            const where = `"${visual.Title}" on "${page.Title}"`;
            if (!/volume_boe/i.test(y)) {
                seen.push(`${where}: its values are ${JSON.stringify(y)}, not the production (volume_boe)`);
                continue;
            }
            const { problems, kind } = axisProblems(table, x);
            if (problems.length === 0) {
                return { page: page.Title, title: visual.Title, table: table.Name, timeAxis: x, values: y, kind };
            }
            seen.push(`${where}: time axis ${JSON.stringify(x)}: ${problems.join("; ")}`);
        }
    }
    throw new Error(seen.length ? `no production chart has the drillable time axis: ${seen.join(" | ")}` : `no chart of a table with a ${DATE} column was found`);
}
