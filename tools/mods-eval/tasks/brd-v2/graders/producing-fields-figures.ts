// mods-eval grader for brd-v2/brd2-producing-fields (R1-R3): replays the agent's read-only script, runs it again with the
// same arguments, and checks that its result gives, for each field, its producing assets, their production over the
// last 12 months of the data and the average per producing asset, ranked by that production, largest first, computed
// here from the raw rows of the ADS fixture: the producing assets are the register's rows (assets: asset_id, field,
// status) whose status is Producing; production_cost (asset_id, month, volume_boe) gives their volumes; the window is
// the 12 latest calendar months of production_cost.month (2025-01..2025-12).
// - A field's record (an array or object holding the field's name as one of its values, or an object property named
//   after the field) must hold, among its numbers (two levels deep, numeric strings included): the number of producing
//   assets (exactly), their production over the 12 months (to 0.5 %) and the average per producing asset (to 0.5 %:
//   the production divided by the number of producing assets, or that divided by 12, a monthly average per asset).
// - Ranking: the fields' records appear in the result in the order of that production, largest first.
// - When the figures follow another rule, it says which: every asset that is not shut in (producing and under
//   contract), or every asset.
// Returns the expected figures in order and the result.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const KEY = "asset_id";
const FIELD = "field";
const STATUS = "status";
const MONTH = "month";
const VOLUME = "volume_boe";
const PRODUCING = "Producing";
const SHUT_IN = "Shut-in";
const WINDOW = 12;

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

function errorOf(result: unknown): string | null {
    if (result && typeof result === "object" && "error" in result) {
        const e = (result as { error: unknown }).error;
        return e ? (typeof e === "string" ? e : JSON.stringify(e)) : null;
    }
    return null;
}

function json(value: unknown): string {
    try {
        return JSON.stringify(value) ?? "";
    } catch {
        return String(value);
    }
}

function asNumber(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === "string") {
        const text = value.trim().replace(/,/g, "").replace(/\s*%$/, "");
        if (/^-?\d*\.?\d+(e[+-]?\d+)?$/i.test(text)) {
            return Number(text);
        }
    }
    return null;
}

/** The numbers in a value, `depth` levels deep. */
function numbersIn(value: unknown, depth: number, out: number[] = []): number[] {
    const n = asNumber(value);
    if (n !== null) {
        out.push(n);
    } else if (depth > 0 && value && typeof value === "object") {
        for (const v of Array.isArray(value) ? value : Object.values(value as Record<string, unknown>)) {
            numbersIn(v, depth - 1, out);
        }
    }
    return out;
}

/** Records by name, in the order first seen: arrays and objects holding a name as a direct value, and object properties named by it. */
function records(value: unknown, out: Map<string, number[][]> = new Map(), depth = 0): Map<string, number[][]> {
    if (depth > 8 || !value || typeof value !== "object") {
        return out;
    }
    const add = (name: string, node: unknown) => {
        const key = name.trim().toLowerCase();
        out.set(key, [...(out.get(key) ?? []), numbersIn(node, 2)]);
    };
    const children = Array.isArray(value) ? value : Object.values(value as Record<string, unknown>);
    for (const child of children) {
        if (typeof child === "string" && asNumber(child) === null) {
            add(child, value);
        }
    }
    if (!Array.isArray(value)) {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            if (v && typeof v === "object") {
                add(k, v);
            }
        }
    }
    for (const child of children) {
        records(child, out, depth + 1);
    }
    return out;
}

const near = (got: number, want: number) => Math.abs(got - want) <= Math.max(0.005 * Math.abs(want), 0.01);

interface Expected {
    assets: number;
    production: number;
}

/** A record's numbers fit a field's figures: the asset count, the production and the average per asset. */
function fits(nums: number[], e: Expected): boolean {
    const average = e.production / e.assets;
    return (
        nums.some((n) => n === e.assets) &&
        nums.some((n) => near(n, e.production)) &&
        nums.some((n) => near(n, average) || near(n, average / WINDOW))
    );
}

export function grade({ document, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const all = Array.from(document.Data.Tables);
    const production = all.find((t) => column(t, KEY) && column(t, MONTH) && column(t, VOLUME));
    const register = all.find((t) => column(t, KEY) && column(t, FIELD) && column(t, STATUS));
    if (!production || !register) {
        throw new Error(`the fixture's tables were not found: a table with ${KEY}, ${MONTH}, ${VOLUME} and one with ${KEY}, ${FIELD}, ${STATUS}`);
    }
    const assetOf = new Map<string, { field: string; status: string }>();
    const rk = DataValueCursor.CreateFormatted(column(register, KEY)!);
    const rf = DataValueCursor.CreateFormatted(column(register, FIELD)!);
    const rs = DataValueCursor.CreateFormatted(column(register, STATUS)!);
    for (const _ of register.GetRows(new IndexSet(register.RowCount, true), rk, rf, rs)) {
        if (rk.IsCurrentValueValid && rf.IsCurrentValueValid) {
            assetOf.set(rk.CurrentValue, { field: rf.CurrentValue, status: rs.IsCurrentValueValid ? rs.CurrentValue : "" });
        }
    }
    const key = DataValueCursor.CreateFormatted(column(production, KEY)!);
    const month = DataValueCursor.CreateTime(column(production, MONTH)!);
    const volume = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const months = new Set<number>();
    const rows: { asset: string; month: number; volume: number }[] = [];
    for (const _ of production.GetRows(new IndexSet(production.RowCount, true), key, month, volume)) {
        if (!month.IsCurrentValueValid || !key.IsCurrentValueValid) {
            continue;
        }
        const m = month.CurrentValue.Year * 12 + month.CurrentValue.Month - 1;
        months.add(m);
        rows.push({ asset: key.CurrentValue, month: m, volume: volume.IsCurrentValueValid ? volume.CurrentValue : 0 });
    }
    const last = new Set([...months].sort((a, b) => a - b).slice(-WINDOW));

    /** The figures per field over the assets a rule keeps. */
    const figures = (keep: (status: string) => boolean) => {
        const out = new Map<string, Expected>();
        for (const [, a] of assetOf) {
            if (keep(a.status)) {
                const e = out.get(a.field) ?? { assets: 0, production: 0 };
                e.assets++;
                out.set(a.field, e);
            }
        }
        for (const r of rows) {
            const a = assetOf.get(r.asset);
            if (a && keep(a.status) && last.has(r.month)) {
                out.get(a.field)!.production += r.volume;
            }
        }
        return out;
    };
    const expected = figures((s) => s === PRODUCING);
    const others: [string, Map<string, Expected>][] = [
        ["every asset that is not shut in (producing and under contract)", figures((s) => s !== SHUT_IN)],
        ["every asset, whatever its status", figures(() => true)]
    ];

    const result = rerun();
    const error = errorOf(result);
    if (error) {
        throw new Error(`the script returned an error: ${error}`);
    }
    const found = records(result);
    const problems: string[] = [];
    for (const [f, want] of expected) {
        const candidates = found.get(f.toLowerCase()) ?? [];
        if (candidates.length === 0) {
            problems.push(`${f}: not in the result`);
        } else if (!candidates.some((nums) => fits(nums, want))) {
            problems.push(
                `${f}: expected ${want.assets} producing assets, ${want.production.toFixed(2)} boe, ${(want.production / want.assets).toFixed(2)} per asset; its record has ${candidates[0]!.slice(0, 8).join(", ") || "no numbers"}`
            );
        }
    }
    if (problems.length > 0) {
        const rule = others.find(([, figs]) => [...figs].filter(([f, e]) => (found.get(f.toLowerCase()) ?? []).some((nums) => fits(nums, e))).length >= figs.size / 2);
        const why = rule ? ` The figures are those of ${rule[0]}, not of the producing assets only.` : "";
        throw new Error(`${problems.length} of ${expected.size} fields have no right figures: ${problems.join("; ")}.${why} Result: ${json(result).slice(0, 400)}`);
    }
    const names = new Map([...expected.keys()].map((f) => [f.toLowerCase(), f]));
    const order = [...found.keys()].filter((k) => names.has(k)).map((k) => names.get(k)!);
    const wrong = order.findIndex((f, i) => i + 1 < order.length && expected.get(f)!.production < expected.get(order[i + 1]!)!.production * 0.999);
    if (wrong >= 0) {
        throw new Error(
            `the fields are not ranked by production, largest first: ${order.map((f) => `${f} ${expected.get(f)!.production.toFixed(2)}`).join(", ")} (${order[wrong]} before ${order[wrong + 1]})`
        );
    }
    return {
        expected: order.map((f) => `${f}: ${expected.get(f)!.assets} producing assets, ${expected.get(f)!.production.toFixed(2)} boe`),
        result
    };
}
