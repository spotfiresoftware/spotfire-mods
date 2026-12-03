// mods-eval grader for the deal screen's page (task brd-v1/brd-deal-net-volume, BRD R5 with R1–R2), on the ADS fixture
// as it is: after the agent's action script has run, some page has a table (a table visualization or a cross table)
// whose rows are exactly the assets of the deal the replayed call names (see deal-net-volume-figures.ts: a string
// argument equal to a deal_name or deal_id of the deals table; its assets are the register's rows with that deal_id),
// with a column holding each one's net production over the last 12 months of data (Σ volume_boe over month_index
// max − 11..max times the register's WI; or that per day, / 365) within 0.5 %.
// - A table visualization (TablePlot): its rows are the rows of its data table that its where clause keeps (the
//   clause is evaluated as a temporary calculated column If(<where>, 1, 0)); the asset column is the one of its shown
//   columns whose values are (≥ 90 %) asset ids or names; each numeric shown column gives a value per asset (its first).
// - A cross table (CrossTablePlot): its rows are the assets of the column named on its row axis that have a row the
//   where clause keeps; each measure of its value axis (split at top-level commas, aliases dropped) is evaluated per
//   asset as a temporary calculated column, with each aggregation without OVER limited to the kept rows and taken
//   OVER the asset column.
// The deal's totals and price on the page are left to the judge. Markings and filtering schemes are not taken into
// account. Asking again (no second page or table) is checked by ../../graders/rerun.ts.
// Returns the visualization it found.
import { Visual } from "spotfire/dxp/application";
import { CrossTablePlot, TableColumn, TablePlot } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const ASSET = "asset_id";
const NAME = "asset_name";
const WI = "WI";
const DEAL = "deal_id";
const DEAL_NAME = "deal_name";
const VOLUME = "volume_boe";
const PERIOD = "month_index";
const MONTHS = 12;
const DAYS = 365;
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

function formatted(table: DataTable, col: DataColumn): string[] {
    const c = DataValueCursor.CreateFormatted(col);
    const out: string[] = [];
    for (const _ of table.GetRows(all(table), c)) out.push(c.IsCurrentValueValid ? c.CurrentValue : "");
    return out;
}

function numeric(table: DataTable, col: DataColumn): (number | null)[] {
    const c = DataValueCursor.CreateNumeric(col);
    const out: (number | null)[] = [];
    for (const _ of table.GetRows(all(table), c)) out.push(c.IsCurrentValueValid ? c.CurrentValue : null);
    return out;
}

/** The expression with each aggregation without OVER limited to the kept rows and taken OVER the asset column. */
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
        const inner = text.slice(m.index + m[0].length, end).trim();
        const over = /^\s*OVER\b/i.test(text.slice(end + 1));
        out += text.slice(at, m.index);
        if (over || !where) out += text.slice(m.index, end + 1);
        else if (inner === "") out += `Sum(If(${ref(where)} = 1, 1, 0))`;
        else out += `${m[1]}(If(${ref(where)} = 1, ${inner}))`;
        if (!over) out += ` OVER (${ref(asset)})`;
        at = end + 1;
        AGGREGATES.lastIndex = at;
    }
    return out + text.slice(at);
}

/** The measures of a value axis: its expression split at top-level commas. */
function measures(expression: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let quote: string | null = null;
    let start = 0;
    for (let i = 0; i < expression.length; i++) {
        const ch = expression[i]!;
        if (quote) {
            if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") quote = ch;
        else if (ch === "(" || ch === "[") depth++;
        else if (ch === ")" || ch === "]") depth--;
        else if (ch === "," && depth === 0) {
            out.push(expression.slice(start, i).trim());
            start = i + 1;
        }
    }
    out.push(expression.slice(start).trim());
    return out.filter((m) => m !== "");
}

interface Shown {
    assets: Set<string>;
    columns: { label: string; values: Map<string, number> }[];
}

/** The assets a table or cross table shows, with a value per asset for each numeric column or measure. */
function readTable(visual: Visual, label: (v: string) => string | null): Shown | string {
    const plot = visual.As(TablePlot);
    const cross = plot ? null : visual.As(CrossTablePlot);
    const data = plot?.Data ?? cross?.Data;
    const table = data?.DataTableReference;
    if (!data || !table) return "not a table with data";
    const added: DataColumn[] = [];
    try {
        const clause = String(data.WhereClauseExpression ?? "").trim();
        const whereColumn: DataColumn | null = clause ? table.Columns.AddCalculatedColumn(WHERE_CHECK, `If(${clause}, 1, 0)`) : null;
        if (whereColumn) {
            added.push(whereColumn);
            if (!whereColumn.IsValid) return `its where clause ${JSON.stringify(clause)} is not a valid expression on ${table.Name}`;
        }
        const keep = whereColumn ? numeric(table, whereColumn).map((v) => v === 1) : new Array<boolean>(table.RowCount).fill(true);
        const isAssetColumn = (c: DataColumn) => {
            const values = formatted(table, c).filter((v, i) => keep[i] && v !== "");
            return values.length > 0 && values.filter((v) => label(v)).length >= 0.9 * values.length;
        };
        const columns: Shown["columns"] = [];
        let assetColumn: DataColumn | undefined;
        let candidates: { label: string; column: DataColumn }[] = [];
        if (plot) {
            const shown = Array.from(plot.TableColumns as unknown as Iterable<TableColumn>).map((tc) => tc.DataColumn).filter((c): c is DataColumn => c != null);
            assetColumn = shown.find(isAssetColumn);
            candidates = shown.filter((c) => c.DataType.IsNumeric).map((c) => ({ label: c.Name, column: c }));
        } else {
            const rows = String(cross!.RowAxis.Expression ?? "");
            const named = [...rows.matchAll(/\[((?:[^\]]|\]\])+)\]/g)].map((m) => column(table, m[1]!.replace(/\]\]/g, "]"))).filter((c): c is DataColumn => c !== null);
            assetColumn = named.find(isAssetColumn);
            if (assetColumn) {
                measures(String(cross!.MeasureAxis.Expression ?? "")).forEach((m, i) => {
                    const c = table.Columns.AddCalculatedColumn(`${VALUE_CHECK}_${i}`, perAsset(m, assetColumn!.Name, whereColumn?.Name ?? null));
                    added.push(c);
                    if (c.IsValid && c.DataType.IsNumeric) candidates.push({ label: m, column: c });
                });
            }
        }
        if (!assetColumn) return `no column of its rows holds the assets (${plot ? "its columns" : "its row axis"}: ${plot ? Array.from(plot.TableColumns as unknown as Iterable<TableColumn>).map((t) => t.Name).join(", ") : String(cross!.RowAxis.Expression)})`;
        const ids = formatted(table, assetColumn).map((v) => label(v));
        const assets = new Set(ids.filter((a, i): a is string => a !== null && keep[i]!));
        for (const c of candidates) {
            const values = new Map<string, number>();
            numeric(table, c.column).forEach((v, i) => {
                const a = ids[i];
                if (a && keep[i] && v !== null && !values.has(a)) values.set(a, v);
            });
            columns.push({ label: c.label, values });
        }
        return { assets, columns };
    } finally {
        for (const c of added.reverse()) table.Columns.Remove(c);
    }
}


export function grade({ document, args }: { document: Spotfire.Dxp.Application.Document; args: Record<string, unknown>; rerun: () => unknown }) {
    const production = tableWith(document, "production_cost", [ASSET, VOLUME, PERIOD]);
    const register = tableWith(document, "assets", [ASSET, WI, DEAL]);
    const deals = tableWith(document, "deals", [DEAL, DEAL_NAME]);
    if (!production || !register || !deals) {
        throw new Error(`the analysis lacks a table with ${ASSET}, ${VOLUME}, ${PERIOD}, one with ${ASSET}, ${WI}, ${DEAL}, or one with ${DEAL}, ${DEAL_NAME}`);
    }
    const dealRows: { id: string; name: string }[] = [];
    {
        const id = DataValueCursor.CreateFormatted(column(deals, DEAL)!);
        const nm = DataValueCursor.CreateFormatted(column(deals, DEAL_NAME)!);
        for (const _ of deals.GetRows(all(deals), id, nm)) dealRows.push({ id: id.CurrentValue, name: nm.CurrentValue });
    }
    const strings = Object.values(args).filter((v): v is string => typeof v === "string").map((v) => v.trim().toLowerCase());
    const deal = dealRows.find((d) => strings.includes(d.name.trim().toLowerCase()) || strings.includes(d.id.trim().toLowerCase()));
    if (!deal) {
        throw new Error(`no argument of the call names a deal (${dealRows.map((d) => `${d.name} (${d.id})`).join(", ")}): its string arguments are ${strings.join(", ")}`);
    }
    const interest = new Map<string, number>();
    const byLabel = new Map<string, string>();
    {
        const id = DataValueCursor.CreateFormatted(column(register, ASSET)!);
        const of = DataValueCursor.CreateFormatted(column(register, DEAL)!);
        const wi = DataValueCursor.CreateNumeric(column(register, WI)!);
        for (const _ of register.GetRows(all(register), id, of, wi)) {
            byLabel.set(id.CurrentValue.toLowerCase(), id.CurrentValue);
            if (of.IsCurrentValueValid && of.CurrentValue === deal.id) interest.set(id.CurrentValue, wi.IsCurrentValueValid ? wi.CurrentValue : 0);
        }
        const nameColumn = column(register, NAME);
        if (nameColumn) {
            const nm = DataValueCursor.CreateFormatted(nameColumn);
            for (const _ of register.GetRows(all(register), id, nm)) if (nm.IsCurrentValueValid) byLabel.set(nm.CurrentValue.toLowerCase(), id.CurrentValue);
        }
    }
    const id = DataValueCursor.CreateFormatted(column(production, ASSET)!);
    const vol = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const period = DataValueCursor.CreateNumeric(column(production, PERIOD)!);
    let last = -Infinity;
    for (const _ of production.GetRows(all(production), period)) if (period.IsCurrentValueValid) last = Math.max(last, period.CurrentValue);
    const gross = new Map<string, number>();
    for (const _ of production.GetRows(all(production), id, vol, period)) {
        byLabel.set(id.CurrentValue.toLowerCase(), id.CurrentValue);
        if (!period.IsCurrentValueValid || period.CurrentValue <= last - MONTHS || !interest.has(id.CurrentValue)) continue;
        gross.set(id.CurrentValue, (gross.get(id.CurrentValue) ?? 0) + (vol.IsCurrentValueValid ? vol.CurrentValue : 0));
    }
    const net = new Map([...interest].map(([a, w]) => [a, (gross.get(a) ?? 0) * w]));
    const members = [...interest.keys()].sort();
    const label = (v: string) => byLabel.get(v.trim().toLowerCase()) ?? null;
    const isNet = (n: number, a: string) => {
        const want = net.get(a)!;
        return Math.abs(n - want) <= 0.005 * want + 1e-9 || Math.abs(n - want / DAYS) <= (0.005 * want) / DAYS + 1e-9;
    };

    const seen: string[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            if (!visual.As(TablePlot) && !visual.As(CrossTablePlot)) continue;
            const where = `"${visual.Title}" on "${page.Title}"`;
            const shown = readTable(visual, label);
            if (typeof shown === "string") {
                seen.push(`${where}: ${shown}`);
                continue;
            }
            const missing = members.filter((a) => !shown.assets.has(a));
            const extra = [...shown.assets].filter((a) => !interest.has(a)).sort();
            if (missing.length || extra.length) {
                seen.push(`${where}: its ${shown.assets.size} assets are not the ${members.length} of ${deal.name}: missing ${missing.join(", ") || "none"}; not in the deal ${extra.join(", ") || "none"}`);
                continue;
            }
            const netColumn = shown.columns.find((c) => members.every((a) => c.values.has(a) && isNet(c.values.get(a)!, a)));
            if (!netColumn) {
                const a = members[0]!;
                seen.push(`${where}: it lists the deal's assets, but no column holds their net production over the last 12 months (e.g. ${a} ${net.get(a)!.toFixed(0)}, gross ${(gross.get(a) ?? 0).toFixed(0)}; its numeric columns: ${shown.columns.map((c) => `${c.label} ${c.values.get(a) ?? "empty"}`).join(", ") || "none"})`);
                continue;
            }
            return { deal: `${deal.name} (${deal.id})`, page: page.Title, title: visual.Title, rows: members.length, net: netColumn.label };
        }
    }
    throw new Error(seen.length ? `no table lists the ${members.length} assets of ${deal.name} with their net production: ${seen.join(" | ")}` : "no table or cross table was found on any page");
}