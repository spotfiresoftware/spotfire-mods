// mods-eval grader for the ADS payback bug (task skills-v7/ads-payback-window): after the mod's valuation script has
// run, each asset's Payback_Months is the first month at which that asset's own running cash flow turns positive,
// computed here from the raw rows of the asset-months table (working interest × ((deck price − differential) × volume
// − opex − capex − abandonment), summed month by month in month-index order), or 999 (or empty) when it never does.
// Then it runs the script again in divestiture on the Strip deck and checks the same. Reads the column the mod writes,
// so it accepts any fix that computes each asset's own running total.
// Returns the payback months found and how many distinct values they take.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const PAYBACK = "Payback_Months";
const NEVER = 999;

function column(table: DataTable, name: string): DataColumn {
    const found = OutParam.create(DataColumn);
    if (!table.Columns.TryGetValue(name, found.out)) {
        throw new Error(`${table.Name} has no ${name} column`);
    }
    return found.value;
}

interface Columns {
    asset: string;
    month: string;
    volume: string;
    opex: string;
    capex: string;
    abandonment: string;
    wi: string;
    differential: string;
    price: string;
}

function numeric(table: DataTable, name: string) {
    return DataValueCursor.CreateNumeric(column(table, name));
}

function read(table: DataTable, mode: string, deck: string, c: Columns) {
    const id = DataValueCursor.CreateFormatted(column(table, c.asset));
    const paid = numeric(table, PAYBACK);
    const month = numeric(table, c.month);
    const inputs = [c.volume, c.opex, c.capex, c.abandonment, c.wi, c.differential, c.price].map((n) => numeric(table, n));
    const [volume, opex, capex, abandonment, wi, differential, price] = inputs;
    const rows = new Map<string, { month: number; cf: number | null }[]>();
    const written = new Map<string, Set<string>>();
    for (const _ of table.GetRows(new IndexSet(table.RowCount, true), id, paid, month, ...inputs)) {
        const asset = String(id.CurrentValue);
        const valid = inputs.every((cursor) => cursor.CurrentDataValue.HasValidValue);
        const v = (cursor: typeof volume) => Number(cursor!.CurrentValue);
        const cf = valid ? v(wi) * ((v(price) - v(differential)) * v(volume) - v(opex) - v(capex) - v(abandonment)) : null;
        if (!rows.has(asset)) {
            rows.set(asset, []);
            written.set(asset, new Set());
        }
        rows.get(asset)!.push({ month: Number(month.CurrentValue), cf });
        written.get(asset)!.add(paid.CurrentDataValue.HasValidValue ? String(Math.round(Number(paid.CurrentValue))) : "empty");
    }
    const wrong: string[] = [];
    const split: string[] = [];
    const skipped: string[] = [];
    const found: Record<string, string> = {};
    for (const [asset, months] of rows) {
        months.sort((a, b) => a.month - b.month);
        const values = [...written.get(asset)!];
        found[asset] = values.join("/");
        if (values.length > 1) {
            split.push(`${asset} (${values.join(" / ")})`);
            continue;
        }
        if (months.every((m) => !m.cf)) {
            skipped.push(asset);
            continue;
        }
        let running = 0;
        let expected = NEVER;
        for (const m of months) {
            running += m.cf ?? 0;
            if (running > 0) {
                expected = m.month;
                break;
            }
        }
        const value = values[0]!;
        const ok = value === String(expected) || (expected === NEVER && value === "empty");
        if (!ok) {
            wrong.push(`${asset} ${value} (expected ${expected})`);
        }
    }
    const distinct = new Set(Object.values(found)).size;
    const problems: string[] = [];
    if (split.length > 0) {
        problems.push(`${split.length} assets have more than one payback: ${split.slice(0, 5).join(", ")}`);
    }
    if (wrong.length > 0) {
        problems.push(`${wrong.length} of ${rows.size - skipped.length} assets have the wrong payback month: ${wrong.slice(0, 8).join(", ")}${wrong.length > 8 ? ", …" : ""}`);
    }
    return { mode: `${mode}, ${deck}`, assets: rows.size, distinct, skipped, problems, found };
}

export function grade({ args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Record<string, unknown>; rerun: (overrides?: Record<string, unknown>) => unknown }) {
    const table = args.sourceTable as DataTable | undefined;
    if (!table) {
        throw new Error("the call has no sourceTable argument");
    }
    const priceFor = (deck: string) =>
        String(deck === "Strip" ? args.priceStripColumn : deck === "Corporate High" ? args.priceCorpHighColumn : args.priceCorpLowColumn);
    const cols = (deck: string): Columns => ({
        asset: String(args.assetIdColumn),
        month: String(args.monthIndexColumn),
        volume: String(args.volumeColumn),
        opex: String(args.opexColumn),
        capex: String(args.capexColumn),
        abandonment: String(args.abandonmentColumn),
        wi: String(args.workingInterestColumn),
        differential: String(args.differentialColumn),
        price: priceFor(deck)
    });
    const firstDeck = String(args.priceDeck || "Corporate Low");
    const readings = [read(table, String(args.screenMode), firstDeck, cols(firstDeck))];
    rerun({ screenMode: "Divestiture", priceDeck: "Strip" });
    readings.push(read(table, "Divestiture", "Strip", cols("Strip")));
    const failed = readings.filter((r) => r.problems.length > 0);
    if (failed.length > 0) {
        throw new Error(failed.map((r) => `${r.mode}: ${r.problems.join("; ")}; ${r.distinct} distinct payback values over ${r.assets} assets`).join(" | "));
    }
    return readings.map(({ mode, assets, distinct, skipped, found }) => ({ mode, assets, distinct, skipped, payback: found }));
}
