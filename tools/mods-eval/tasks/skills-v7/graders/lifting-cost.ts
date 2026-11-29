// mods-eval grader for the lifting-cost chart (task skills-v7/reuse-lifting-cost), on the ADS fixture as it is: after
// the agent's script has run, some bar chart has one bar per asset (its category axis reads [asset_id] and no month
// column), its bars sorted by value (SortedBars, highest first), and its value per asset is the asset's lifting cost:
// its total opex_usd over its total volume_boe, computed here from the raw rows of the asset-months table (the table
// with asset_id, opex_usd, volume_boe and a month column: production_cost), to 0.5 %. The chart may be on that table
// or on a table the mod derived from it (one row per asset). The value axis is evaluated per asset on the chart's own
// table by giving each of its aggregations an OVER ([asset_id]) and adding it as a temporary calculated column, so a
// ratio of sums on the axis, an average of a per-asset calculated column, and the lifting-cost column of a derived
// per-asset table all pass, while an average of the monthly ratios does not.
// Returns the chart it found, with the highest and lowest bars.
import { BarChart } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const ASSET = "asset_id";
const COST = "opex_usd";
const VOLUME = "volume_boe";
const PERIODS = ["month", "month_index"];
const AGGREGATES = /\b(Sum|Avg|Count|Min|Max|Median|UniqueCount|First|Last|Mean)\s*\(/gi;

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

function mentions(expression: string, name: string): boolean {
    return expression.toLowerCase().includes(`[${name.toLowerCase()}]`);
}

/** The expression with ` OVER ([asset_id])` after each aggregation that has no OVER, and without `as [...]` aliases. */
function perAsset(expression: string): string {
    const text = expression.replace(/\s+as\s+\[[^\]]*\]/gi, "").trim();
    let out = "";
    let at = 0;
    AGGREGATES.lastIndex = 0;
    for (let m = AGGREGATES.exec(text); m; m = AGGREGATES.exec(text)) {
        if (m.index < at) {
            continue;
        }
        let depth = 0;
        let end = m.index + m[0].length - 1;
        for (; end < text.length; end++) {
            if (text[end] === "(") depth++;
            if (text[end] === ")" && --depth === 0) break;
        }
        out += text.slice(at, end + 1);
        at = end + 1;
        if (!/^\s*OVER\b/i.test(text.slice(at))) {
            out += ` OVER ([${ASSET}])`;
        }
        AGGREGATES.lastIndex = at;
    }
    return out + text.slice(at);
}

/**
 * Each asset's total cost over its total volume, from the raw rows: with the cost of every month, and with only the
 * cost of the months that have a volume (the months whose volume is missing left out). Either passes.
 */
function truth(table: DataTable): Map<string, [number, number]> {
    const id = DataValueCursor.CreateFormatted(column(table, ASSET)!);
    const cost = DataValueCursor.CreateNumeric(column(table, COST)!);
    const volume = DataValueCursor.CreateNumeric(column(table, VOLUME)!);
    const sums = new Map<string, { cost: number; reported: number; volume: number }>();
    for (const _ of table.GetRows(new IndexSet(table.RowCount, true), id, cost, volume)) {
        const s = sums.get(String(id.CurrentValue)) ?? { cost: 0, reported: 0, volume: 0 };
        const c = cost.CurrentDataValue.HasValidValue ? Number(cost.CurrentValue) : 0;
        s.cost += c;
        if (volume.CurrentDataValue.HasValidValue) {
            s.volume += Number(volume.CurrentValue);
            s.reported += c;
        }
        sums.set(String(id.CurrentValue), s);
    }
    const out = new Map<string, [number, number]>();
    for (const [asset, s] of sums) {
        if (s.volume > 0) out.set(asset, [s.cost / s.volume, s.reported / s.volume]);
    }
    return out;
}

/** The value axis per asset, evaluated as a temporary calculated column; throws when Spotfire rejects it. */
function evaluate(table: DataTable, expression: string): Map<string, number | null> {
    const temp = table.Columns.AddCalculatedColumn("mods_eval_lifting_cost_check", perAsset(expression));
    try {
        if (!temp.IsValid) {
            throw new Error(`its value axis, evaluated per asset as ${JSON.stringify(perAsset(expression))}, is not a valid expression`);
        }
        const id = DataValueCursor.CreateFormatted(column(table, ASSET)!);
        const value = DataValueCursor.CreateNumeric(temp);
        const out = new Map<string, number | null>();
        for (const _ of table.GetRows(new IndexSet(table.RowCount, true), id, value)) {
            out.set(String(id.CurrentValue), value.CurrentDataValue.HasValidValue ? Number(value.CurrentValue) : null);
        }
        return out;
    } finally {
        table.Columns.Remove(temp);
    }
}

export function grade({ document }: { document: Spotfire.Dxp.Application.Document }) {
    const facts = Array.from(document.Data.Tables).find(
        (t) => column(t, ASSET) && column(t, COST) && column(t, VOLUME) && PERIODS.some((p) => column(t, p))
    );
    if (!facts) {
        throw new Error(`no table with ${ASSET}, ${COST}, ${VOLUME} and a month column was found`);
    }
    const expected = truth(facts);
    const seen: string[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const chart = visual.As(BarChart);
            const table = chart?.Data.DataTableReference;
            if (!chart || !table || !column(table, ASSET)) {
                continue;
            }
            const where = `"${visual.Title}" on "${page.Title}"`;
            const x = String(chart.XAxis.Expression ?? "");
            const y = String(chart.YAxis.Expression ?? "");
            const problems: string[] = [];
            if (!mentions(x, ASSET) || PERIODS.some((p) => mentions(x, p))) {
                problems.push(`its bars are ${JSON.stringify(x)}, not one per asset`);
            }
            if (!chart.SortedBars) {
                problems.push("its bars are not sorted by value");
            }
            if (problems.length > 0) {
                seen.push(`${where}: ${problems.join("; ")}`);
                continue;
            }
            let actual: Map<string, number | null>;
            try {
                actual = evaluate(table, y);
            } catch (e) {
                seen.push(`${where}: ${(e as Error).message}`);
                continue;
            }
            const off: string[] = [];
            for (const [asset, wants] of expected) {
                const got = actual.get(asset);
                const near = (want: number) => got !== null && got !== undefined && Math.abs(got - want) <= 0.005 * Math.abs(want);
                if (!wants.some(near)) {
                    off.push(`${asset} ${got === null || got === undefined ? "empty" : got.toFixed(2)} (expected ${wants[0].toFixed(2)})`);
                }
            }
            if (off.length > 0) {
                seen.push(`${where}: ${off.length} of ${expected.size} assets have the wrong lifting cost: ${off.slice(0, 6).join(", ")}`);
                continue;
            }
            const ranked = [...expected].map(([a, [v]]) => [a, v] as const).sort((a, b) => b[1] - a[1]);
            return {
                page: page.Title,
                title: visual.Title,
                bars: x,
                values: y,
                highest: `${ranked[0]![0]} ${ranked[0]![1].toFixed(2)}`,
                lowest: `${ranked[ranked.length - 1]![0]} ${ranked[ranked.length - 1]![1].toFixed(2)}`
            };
        }
    }
    throw new Error(seen.length ? `no bar chart shows each asset's lifting cost: ${seen.join(" | ")}` : `no bar chart of a table with ${ASSET} was found`);
}
