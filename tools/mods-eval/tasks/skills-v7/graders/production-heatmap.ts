// mods-eval grader for the production heat map (task skills-v7/feature-production-heatmap), on the ADS fixture as it
// is: after the agent's script has run, some heat map on the asset-months table (production_cost) has one row per
// asset (its Y axis reads [asset_id] and no date), one column per calendar month (its X axis reads [month] at the
// month level and keeps the years apart), and cells of the production (its measure axis aggregates [volume_boe]).
// Accepted column axes: <[month]> (the date itself, one per month in the fixture), BinByDateTime([month], "Year…Month",
// n) shown at Month (no n, or an n past the last level: Month last), or Year([month]) and Month([month]) nested.
// Month([month]) alone, or a year or quarter level, merges months of different years and fails. Returns the heat map
// it found.
import { HeatMap } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable } from "spotfire/dxp/data";

const ASSET = "asset_id";
const DATE = "month";
const VOLUME = "volume_boe";

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

function mentions(expression: string, name: string): boolean {
    return expression.toLowerCase().includes(`[${name.toLowerCase()}]`);
}

/** Why the column axis is not one column per calendar month, or null when it is. */
function monthProblem(x: string): string | null {
    const compact = x.replace(/\s+/g, "");
    const bin = /BinByDateTime\(\[([^\]]+)\],"([^"]*)"(?:,(\d+))?\)/i.exec(compact);
    if (bin) {
        if (bin[1]!.toLowerCase() !== DATE) {
            return `it bins [${bin[1]}], not [${DATE}]`;
        }
        const levels = bin[2]!.split(".").map((l) => l.toLowerCase());
        // Spotfire opens a level past the last one on the last: "Year.Month", 2 rendered the same 60 month columns as
        // "Year.Month", 1 (runs/copilot-v6.1-20261201, v6.1-sdk trials 1 and 2).
        const shown = Math.min(bin[3] === undefined ? levels.length - 1 : Number(bin[3]), levels.length - 1);
        if (levels[shown] !== "month") {
            return `it shows the ${levels[shown] ?? `level ${shown}`} level of ${bin[2]}, not months`;
        }
        if (!levels.slice(0, shown).includes("year")) {
            return `its levels ${bin[2]} have no year above the month, so the same month of different years is one column`;
        }
        return null;
    }
    if (new RegExp(`^<\\[${DATE}\\]>$`, "i").test(compact)) {
        return null;
    }
    const hasYear = new RegExp(`Year\\(\\[${DATE}\\]\\)`, "i").test(compact);
    const hasMonth = new RegExp(`Month\\(\\[${DATE}\\]\\)`, "i").test(compact);
    if (hasYear && hasMonth) {
        return null;
    }
    if (hasMonth) {
        return "it is the month of the year only, so the same month of different years is one column";
    }
    return mentions(x, DATE) ? "it is not one column per month" : `it does not read [${DATE}]`;
}

export function grade({ document }: { document: Spotfire.Dxp.Application.Document }) {
    const seen: string[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const heatMap = visual.As(HeatMap);
            const table = heatMap?.Data.DataTableReference;
            if (!heatMap || !table || !column(table, ASSET) || !column(table, DATE) || !column(table, VOLUME)) {
                continue;
            }
            const x = String(heatMap.XAxis.Expression ?? "");
            const y = String(heatMap.YAxis.Expression ?? "");
            const cells = String(heatMap.MeasureAxis.Expression ?? "");
            const problems: string[] = [];
            if (!mentions(y, ASSET) || mentions(y, DATE)) {
                problems.push(`its rows are ${JSON.stringify(y)}, not one per asset`);
            }
            const month = monthProblem(x);
            if (month) {
                problems.push(`its columns ${JSON.stringify(x)}: ${month}`);
            }
            if (!mentions(cells, VOLUME) || !/\b(Sum|Avg|Mean|Max|Median)\s*\(/i.test(cells)) {
                problems.push(`its cells are ${JSON.stringify(cells)}, not the production (an aggregate of [${VOLUME}])`);
            }
            if (problems.length === 0) {
                return { page: page.Title, title: visual.Title, rows: y, columns: x, cells };
            }
            seen.push(`"${visual.Title}" on "${page.Title}": ${problems.join("; ")}`);
        }
    }
    throw new Error(seen.length ? `no heat map shows production by asset and month: ${seen.join(" | ")}` : `no heat map of a table with ${ASSET}, ${DATE} and ${VOLUME} was found`);
}
