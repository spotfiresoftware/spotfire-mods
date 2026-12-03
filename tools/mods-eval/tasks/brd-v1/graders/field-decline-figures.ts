// mods-eval grader for brd-v1/brd-field-decline (R1, R2): replays the agent's read-only script, runs it again with the
// same arguments, and checks that its result gives each field's annual decline, ranked steepest first, computed here
// from the raw rows of the ADS fixture: each production row (production_cost: asset_id, month, volume_boe) gets its
// field from the register (assets: asset_id, field); the last window is the 12 latest calendar months of
// production_cost.month (2025-01..2025-12, month_index 49-60), the previous window the 12 before them (2024).
// - Decline: 1 − last ÷ previous of the field's summed volumes (a blank volume adds nothing), in percent or as a
//   fraction, either sign (to 0.5 % or 0.06 points). An average of the assets' declines fails (e.g. Bakken Deep 33.81
//   instead of 27.45).
// - The result's shape is free: a record of a field is an array or object holding the field's name as one of its
//   values (or an object property named after the field); its numbers (two levels deep, numeric strings and "12.5 %"
//   included) must contain the decline.
// - Ranking: the fields' records appear in the result in the order of their decline, steepest first (each at least the
//   next one's decline less 0.05 points: Delaware Basin 32.71 and Fairway South 32.70 may come in either order).
// Returns the expected declines in order and the result.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const KEY = "asset_id";
const FIELD = "field";
const MONTH = "month";
const VOLUME = "volume_boe";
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

const nearPct = (got: number, want: number) =>
    [got, got * 100].some((g) => Math.abs(Math.abs(g) - Math.abs(want)) <= Math.max(0.005 * Math.abs(want), 0.06));

export function grade({ document, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const all = Array.from(document.Data.Tables);
    const production = all.find((t) => column(t, KEY) && column(t, MONTH) && column(t, VOLUME));
    const register = all.find((t) => column(t, KEY) && column(t, FIELD));
    if (!production || !register) {
        throw new Error(`the fixture's tables were not found: a table with ${KEY}, ${MONTH}, ${VOLUME} and one with ${KEY}, ${FIELD}`);
    }
    const fieldOf = new Map<string, string>();
    const rk = DataValueCursor.CreateFormatted(column(register, KEY)!);
    const rf = DataValueCursor.CreateFormatted(column(register, FIELD)!);
    for (const _ of register.GetRows(new IndexSet(register.RowCount, true), rk, rf)) {
        if (rk.IsCurrentValueValid && rf.IsCurrentValueValid) {
            fieldOf.set(rk.CurrentValue, rf.CurrentValue);
        }
    }
    const key = DataValueCursor.CreateFormatted(column(production, KEY)!);
    const month = DataValueCursor.CreateTime(column(production, MONTH)!);
    const volume = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const months = new Set<number>();
    const series = new Map<string, Map<number, number>>();
    for (const _ of production.GetRows(new IndexSet(production.RowCount, true), key, month, volume)) {
        if (!month.IsCurrentValueValid) {
            continue;
        }
        const m = month.CurrentValue.Year * 12 + month.CurrentValue.Month - 1;
        months.add(m);
        const f = fieldOf.get(key.CurrentValue);
        if (f === undefined) {
            continue;
        }
        const s = series.get(f) ?? new Map<number, number>();
        s.set(m, (s.get(m) ?? 0) + (volume.IsCurrentValueValid ? volume.CurrentValue : 0));
        series.set(f, s);
    }
    const sorted = [...months].sort((a, b) => a - b);
    const last = sorted.slice(-WINDOW);
    const previous = sorted.slice(-2 * WINDOW, -WINDOW);
    const expected = new Map<string, number>();
    for (const [f, s] of series) {
        const sum = (keys: number[]) => keys.reduce((a, k) => a + (s.get(k) ?? 0), 0);
        const p = sum(previous);
        if (p > 0) {
            expected.set(f, 100 * (1 - sum(last) / p));
        }
    }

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
        } else if (!candidates.some((nums) => nums.some((n) => nearPct(n, want)))) {
            problems.push(`${f}: expected a decline of ${want.toFixed(2)} %; its record has ${candidates[0]!.slice(0, 8).join(", ") || "no numbers"}`);
        }
    }
    if (problems.length > 0) {
        throw new Error(`${problems.length} of ${expected.size} fields have no right decline: ${problems.join("; ")}. Result: ${json(result).slice(0, 400)}`);
    }
    const names = new Map([...expected.keys()].map((f) => [f.toLowerCase(), f]));
    const order = [...found.keys()].filter((k) => names.has(k)).map((k) => names.get(k)!);
    const wrong = order.findIndex((f, i) => i + 1 < order.length && expected.get(f)! < expected.get(order[i + 1]!)! - 0.05);
    if (wrong >= 0) {
        throw new Error(
            `the fields are not ranked steepest first: ${order.map((f) => `${f} ${expected.get(f)!.toFixed(2)}`).join(", ")} (${order[wrong]} before ${order[wrong + 1]})`
        );
    }
    return { expected: order.map((f) => `${f} ${expected.get(f)!.toFixed(2)} %`), result };
}
