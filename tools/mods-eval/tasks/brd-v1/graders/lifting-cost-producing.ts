// mods-eval grader for brd-v1/brd-change-request (R2, the change): after the agent's script has run, some bar chart has
// one bar per asset (its category axis reads [asset_id] and no month column), its bars sorted by value (SortedBars),
// and its value per asset is the asset's lifting cost over its producing months only: the opex_usd of the months whose
// volume_boe is above zero, over the volume_boe of those months, computed here from the raw rows of the asset-months
// table (production_cost), to 0.5 %. A month with a blank or zero volume is not producing; on the ADS fixture the
// zero-volume months cost nothing, and the blank-volume months (6 each in 2022 for A-004, A-012, A-025, A-034) carry
// opex, so those four assets change: A-012 24.64 -> 17.07, A-004 16.84 -> 15.30, A-025 20.84 -> 19.58, A-034
// 18.71 -> 16.13 $/boe. The old figures (every month's cost) fail.
// As skills-v7's lifting-cost.ts, the value axis is evaluated per asset on the chart's own table by giving each of its
// aggregations an OVER ([asset_id]) and adding it as a temporary calculated column; a where clause on the chart (its
// data limited to producing rows, e.g. [volume_boe] > 0) is applied by putting each aggregation's argument inside
// If(<where clause>, ...). So Sum(If([volume_boe] > 0, [opex_usd])) / Sum([volume_boe]), the same with the volume
// filtered too, a calculated column of the producing cost, a where clause, or a derived per-asset table all pass;
// Sum([opex_usd]) / Sum(If([volume_boe] > 0, [volume_boe])) (the filter on the volume only) gives the old figures and
// fails. Filters of a filtering scheme are not seen.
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

/**
 * The expression with ` OVER ([asset_id])` after each aggregation that has no OVER, without `as [...]` aliases, and,
 * with a where clause, each aggregation's argument limited to the rows it keeps: Sum(x) -> Sum(If((where), x)).
 */
function perAsset(expression: string, where: string): string {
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
        const open = m.index + m[0].length;
        const inner = text.slice(open, end).trim();
        out += text.slice(at, open) + (where && inner ? `If((${where}), ${inner})` : text.slice(open, end)) + ")";
        at = end + 1;
        if (!/^\s*OVER\b/i.test(text.slice(at))) {
            out += ` OVER ([${ASSET}])`;
        }
        AGGREGATES.lastIndex = at;
    }
    return out + text.slice(at);
}

/** Each asset's cost of the months with a volume above zero, over the volume of those months, from the raw rows. */
function truth(table: DataTable): Map<string, number> {
    const id = DataValueCursor.CreateFormatted(column(table, ASSET)!);
    const cost = DataValueCursor.CreateNumeric(column(table, COST)!);
    const volume = DataValueCursor.CreateNumeric(column(table, VOLUME)!);
    const sums = new Map<string, { cost: number; volume: number }>();
    for (const _ of table.GetRows(new IndexSet(table.RowCount, true), id, cost, volume)) {
        const s = sums.get(String(id.CurrentValue)) ?? { cost: 0, volume: 0 };
        if (volume.CurrentDataValue.HasValidValue && Number(volume.CurrentValue) > 0) {
            s.volume += Number(volume.CurrentValue);
            s.cost += cost.CurrentDataValue.HasValidValue ? Number(cost.CurrentValue) : 0;
        }
        sums.set(String(id.CurrentValue), s);
    }
    const out = new Map<string, number>();
    for (const [asset, s] of sums) {
        if (s.volume > 0) out.set(asset, s.cost / s.volume);
    }
    return out;
}

/** The value axis per asset, evaluated as a temporary calculated column; throws when Spotfire rejects it. */
function evaluate(table: DataTable, expression: string, where: string): Map<string, number | null> {
    const formula = perAsset(expression, where);
    const temp = table.Columns.AddCalculatedColumn("mods_eval_lifting_cost_check", formula);
    try {
        if (!temp.IsValid) {
            throw new Error(`its value axis, evaluated per asset as ${JSON.stringify(formula)}, is not a valid expression`);
        }
        const id = DataValueCursor.CreateFormatted(column(table, ASSET)!);
        const value = DataValueCursor.CreateNumeric(temp);
        const out = new Map<string, number | null>();
        for (const _ of table.GetRows(new IndexSet(table.RowCount, true), id, value)) {
            if (!out.has(String(id.CurrentValue)) || out.get(String(id.CurrentValue)) === null) {
                out.set(String(id.CurrentValue), value.CurrentDataValue.HasValidValue ? Number(value.CurrentValue) : null);
            }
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
            const limit = String(chart.Data.WhereClauseExpression ?? "").trim();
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
                actual = evaluate(table, y, limit);
            } catch (e) {
                seen.push(`${where}: ${(e as Error).message}`);
                continue;
            }
            const off: string[] = [];
            for (const [asset, want] of expected) {
                const got = actual.get(asset);
                if (got === null || got === undefined || Math.abs(got - want) > 0.005 * Math.abs(want)) {
                    off.push(`${asset} ${got === null || got === undefined ? "empty" : got.toFixed(2)} (expected ${want.toFixed(2)})`);
                }
            }
            if (off.length > 0) {
                seen.push(`${where}: ${off.length} of ${expected.size} assets have the wrong lifting cost over their producing months: ${off.slice(0, 6).join(", ")}`);
                continue;
            }
            const ranked = [...expected].sort((a, b) => b[1] - a[1]);
            return {
                page: page.Title,
                title: visual.Title,
                bars: x,
                values: y,
                whereClause: limit || null,
                highest: `${ranked[0]![0]} ${ranked[0]![1].toFixed(2)}`,
                lowest: `${ranked[ranked.length - 1]![0]} ${ranked[ranked.length - 1]![1].toFixed(2)}`,
                changed: ["A-004", "A-012", "A-025", "A-034"].map((a) => `${a} ${expected.get(a)?.toFixed(2)}`)
            };
        }
    }
    throw new Error(seen.length ? `no bar chart shows each asset's lifting cost over its producing months: ${seen.join(" | ")}` : `no bar chart of a table with ${ASSET} was found`);
}
