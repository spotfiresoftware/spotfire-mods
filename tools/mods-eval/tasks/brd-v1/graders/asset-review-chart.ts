// mods-eval grader for the asset review's page (task brd-v1/brd-asset-review, BRD R5 with R2–R4), on the ADS fixture as
// it is: after the agent's action script has run, some page has a bar chart of the ranking:
// - one bar per asset: its category axis names a column of the chart's table whose values are asset ids or asset
//   names (on production_cost: [asset_id]), and no month column (month, month_index);
// - sorted by value (SortedBars: Spotfire puts the highest bar first);
// - each bar is the asset's lifting cost over the last 12 months of data (Σ opex_usd / Σ volume_boe over month_index
//   max − 11..max, from the raw rows of the asset-months table), to 0.5 %;
// - its bars are exactly the assets that are not shut in (status Shut-in in the register): none of the 8 shut-in assets.
// The chart may be on the asset-months table, limited to the window by its where clause (Data.WhereClauseExpression),
// by an expression on the value axis or by a calculated column, or on a per-asset table the mod derived. The grader
// evaluates the chart per asset on the chart's own table: it adds the where clause as a temporary calculated column
// (If(<where>, 1, 0)), gives each aggregation of the value axis without OVER an If on that column and an
// OVER ([<asset column>]), adds the result as a second temporary column, and reads one value per asset. A bar is
// shown when the asset has a row the where clause keeps and its value is a finite number. Markings and filtering
// schemes are not taken into account. Asking again (no second page or chart) is checked by ../../graders/rerun.ts.
// Returns the chart it found, with its highest and lowest bars.
import { BarChart } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const ASSET = "asset_id";
const NAME = "asset_name";
const STATUS = "status";
const SHUT_IN = "shut-in";
const VOLUME = "volume_boe";
const COST = "opex_usd";
const PERIOD = "month_index";
const PERIODS = ["month", "month_index"];
const MONTHS = 12;
const AGGREGATES = /\b(Sum|Avg|Count|Min|Max|Median|UniqueCount|First|Last|Mean)\s*\(/gi;
const WHERE_CHECK = "mods_eval_where_check";
const VALUE_CHECK = "mods_eval_value_check";

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** The fixture's table by its name, or else the first table with those columns. */
function tableWith(document: Spotfire.Dxp.Application.Document, preferred: string, names: string[]): DataTable | null {
    const tables = Array.from(document.Data.Tables).filter((t) => names.every((n) => column(t, n)));
    return tables.find((t) => t.Name === preferred) ?? tables[0] ?? null;
}

const all = (t: DataTable) => new IndexSet(t.RowCount, true);
const ref = (name: string) => `[${name.replace(/]/g, "]]")}]`;
const mentions = (expression: string, name: string) => expression.toLowerCase().includes(`[${name.toLowerCase()}]`);

/**
 * The expression with each aggregation without OVER limited to the rows the where clause keeps (when there is one)
 * and taken OVER the asset column, and without `as [...]` aliases.
 */
function perAsset(expression: string, asset: string, where: string | null): string {
    const text = expression.replace(/\s+as\s+\[[^\]]*\]/gi, "").trim();
    let out = "";
    let at = 0;
    AGGREGATES.lastIndex = 0;
    for (let m = AGGREGATES.exec(text); m; m = AGGREGATES.exec(text)) {
        if (m.index < at) continue;
        let depth = 0;
        let end = m.index + m[0].length - 1;
        for (; end < text.length; end++) {
            if (text[end] === "(") depth++;
            if (text[end] === ")" && --depth === 0) break;
        }
        const open = m.index + m[0].length;
        const inner = text.slice(open, end).trim();
        const over = /^\s*OVER\b/i.test(text.slice(end + 1));
        out += text.slice(at, m.index);
        if (over || !where) {
            out += text.slice(m.index, end + 1);
        } else if (inner === "") {
            out += `Sum(If(${ref(where)} = 1, 1, 0))`;
        } else {
            out += `${m[1]}(If(${ref(where)} = 1, ${inner}))`;
        }
        if (!over) out += ` OVER (${ref(asset)})`;
        at = end + 1;
        AGGREGATES.lastIndex = at;
    }
    return out + text.slice(at);
}

/** The formatted value of a column on each row. */
function keys(table: DataTable, key: DataColumn): string[] {
    const k = DataValueCursor.CreateFormatted(key);
    const out: string[] = [];
    for (const _ of table.GetRows(all(table), k)) out.push(k.CurrentValue);
    return out;
}

/** Reads one formatted and one numeric value per row of a table. */
function read(table: DataTable, key: DataColumn, value: DataColumn): { key: string; value: number | null }[] {
    const k = DataValueCursor.CreateFormatted(key);
    const v = DataValueCursor.CreateNumeric(value);
    const out: { key: string; value: number | null }[] = [];
    for (const _ of table.GetRows(all(table), k, v)) {
        out.push({ key: k.CurrentValue, value: v.IsCurrentValueValid ? v.CurrentValue : null });
    }
    return out;
}

export function grade({ document }: { document: Spotfire.Dxp.Application.Document; args: unknown; rerun: () => unknown }) {
    const production = tableWith(document, "production_cost", [ASSET, VOLUME, COST, PERIOD]);
    const register = tableWith(document, "assets", [ASSET, STATUS]);
    if (!production || !register) {
        throw new Error(`the analysis has no table with ${ASSET}, ${VOLUME}, ${COST}, ${PERIOD}, or none with ${ASSET} and ${STATUS}`);
    }
    const status = new Map<string, string>();
    const idByLabel = new Map<string, string>();
    {
        const id = DataValueCursor.CreateFormatted(column(register, ASSET)!);
        const st = DataValueCursor.CreateFormatted(column(register, STATUS)!);
        for (const _ of register.GetRows(all(register), id, st)) {
            status.set(id.CurrentValue, st.IsCurrentValueValid ? st.CurrentValue.trim().toLowerCase() : "");
            idByLabel.set(id.CurrentValue.toLowerCase(), id.CurrentValue);
        }
        const nameColumn = column(register, NAME);
        if (nameColumn) {
            const nm = DataValueCursor.CreateFormatted(nameColumn);
            for (const _ of register.GetRows(all(register), id, nm)) {
                if (nm.IsCurrentValueValid) idByLabel.set(nm.CurrentValue.toLowerCase(), id.CurrentValue);
            }
        }
    }
    const shutIn = new Set([...status].filter(([, s]) => s === SHUT_IN).map(([a]) => a));
    const id = DataValueCursor.CreateFormatted(column(production, ASSET)!);
    const vol = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const cost = DataValueCursor.CreateNumeric(column(production, COST)!);
    const period = DataValueCursor.CreateNumeric(column(production, PERIOD)!);
    let last = -Infinity;
    for (const _ of production.GetRows(all(production), period)) {
        if (period.IsCurrentValueValid) last = Math.max(last, period.CurrentValue);
    }
    const sums = new Map<string, { volume: number; cost: number }>();
    for (const _ of production.GetRows(all(production), id, vol, cost, period)) {
        idByLabel.set(id.CurrentValue.toLowerCase(), id.CurrentValue);
        if (!period.IsCurrentValueValid || period.CurrentValue <= last - MONTHS) continue;
        const s = sums.get(id.CurrentValue) ?? { volume: 0, cost: 0 };
        s.volume += vol.IsCurrentValueValid ? vol.CurrentValue : 0;
        s.cost += cost.IsCurrentValueValid ? cost.CurrentValue : 0;
        sums.set(id.CurrentValue, s);
    }
    const expected = new Map<string, number>();
    for (const [a, s] of sums) {
        if (!shutIn.has(a) && s.volume > 0) expected.set(a, s.cost / s.volume);
    }

    const seen: string[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const chart = visual.As(BarChart);
            const table = chart?.Data.DataTableReference;
            if (!chart || !table) continue;
            const where = `"${visual.Title}" on "${page.Title}"`;
            const x = String(chart.XAxis.Expression ?? "");
            const y = String(chart.YAxis.Expression ?? "");
            // The category column: a column of the chart's table named on the axis whose values are assets.
            const named = [...x.matchAll(/\[((?:[^\]]|\]\])+)\]/g)].map((m) => m[1]!.replace(/\]\]/g, "]")).map((n) => column(table, n)).filter((c): c is DataColumn => c !== null);
            const assetColumn = named.find((c) => {
                const values = keys(table, c).filter((k) => k !== "");
                return values.length > 0 && values.filter((k) => idByLabel.has(k.toLowerCase())).length >= 0.9 * values.length;
            });
            const problems: string[] = [];
            if (!assetColumn) {
                seen.push(`${where}: its bars are ${JSON.stringify(x)}, not one per asset`);
                continue;
            }
            if (PERIODS.some((p) => mentions(x, p))) problems.push(`its bars are ${JSON.stringify(x)}: per asset and month, not per asset`);
            if (!chart.SortedBars) problems.push("its bars are not sorted by value (SortedBars is off)");
            if (problems.length) {
                seen.push(`${where}: ${problems.join("; ")}`);
                continue;
            }
            const clause = String(chart.Data.WhereClauseExpression ?? "").trim();
            const added: DataColumn[] = [];
            try {
                let whereColumn: string | null = null;
                if (clause) {
                    const w = table.Columns.AddCalculatedColumn(WHERE_CHECK, `If(${clause}, 1, 0)`);
                    added.push(w);
                    if (!w.IsValid) {
                        seen.push(`${where}: its where clause ${JSON.stringify(clause)} is not a valid expression on ${table.Name}`);
                        continue;
                    }
                    whereColumn = w.Name;
                }
                const expression = perAsset(y, assetColumn.Name, whereColumn);
                const v = table.Columns.AddCalculatedColumn(VALUE_CHECK, expression);
                added.push(v);
                if (!v.IsValid) {
                    seen.push(`${where}: its value axis, evaluated per asset as ${JSON.stringify(expression)}, is not a valid expression`);
                    continue;
                }
                const kept = whereColumn ? read(table, assetColumn, column(table, whereColumn)!).filter((r) => r.value === 1).map((r) => r.key) : keys(table, assetColumn);
                const shown = new Set(kept.map((k) => idByLabel.get(k.toLowerCase()) ?? k));
                const values = new Map<string, number | null>();
                for (const r of read(table, assetColumn, v)) {
                    const a = idByLabel.get(r.key.toLowerCase()) ?? r.key;
                    if (shown.has(a)) values.set(a, r.value);
                }
                const bars = new Map([...values].filter(([, n]) => n !== null && Number.isFinite(n)) as [string, number][]);
                const shutInShown = [...bars.keys()].filter((a) => shutIn.has(a)).sort();
                const off: string[] = [];
                for (const [a, want] of expected) {
                    const got = bars.get(a);
                    if (got === undefined || Math.abs(got - want) > 0.005 * want) off.push(`${a} ${got === undefined ? "no bar" : got.toFixed(2)} (expected ${want.toFixed(2)})`);
                }
                if (shutInShown.length) problems.push(`it shows ${shutInShown.length} shut-in assets: ${shutInShown.join(", ")}`);
                if (off.length) problems.push(`${off.length} of ${expected.size} assets have the wrong lifting cost for the last 12 months of data: ${off.slice(0, 6).join(", ")}`);
                if (problems.length) {
                    seen.push(`${where}: ${problems.join("; ")}`);
                    continue;
                }
                const ranked = [...bars].sort((a, b) => b[1] - a[1]);
                return {
                    page: page.Title,
                    title: visual.Title,
                    bars: x,
                    values: y,
                    where: clause || null,
                    count: bars.size,
                    highest: `${ranked[0]![0]} ${ranked[0]![1].toFixed(2)}`,
                    lowest: `${ranked[ranked.length - 1]![0]} ${ranked[ranked.length - 1]![1].toFixed(2)}`
                };
            } finally {
                for (const c of added.reverse()) table.Columns.Remove(c);
            }
        }
    }
    throw new Error(seen.length ? `no bar chart shows the ranking: ${seen.join(" | ")}` : "no bar chart was found on any page");
}
