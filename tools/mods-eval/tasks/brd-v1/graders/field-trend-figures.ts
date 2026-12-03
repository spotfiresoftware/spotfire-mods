// mods-eval grader for brd-v1/brd-field-trend-grain (R2, R3): replays the agent's read-only script, runs it again with
// the same arguments, and checks that its result gives the field's figures, computed here from the raw rows of the ADS
// fixture: the field's assets from the register (assets: asset_id, field), their rows of the production table
// (production_cost: asset_id, month, volume_boe).
// - The field: a string argument whose value is a field of the register (case and spaces ignored).
// - The months of the data: the distinct calendar months of production_cost.month; the first window is the 12
//   earliest, the last window the 12 latest (2021-01..2021-12 and 2025-01..2025-12 on the fixture; month_index 1-12
//   and 49-60). A blank volume adds nothing.
// - Expected: the total over all months, the first-12 and last-12 sums (each to 0.5 %), and the change
//   (last − first) ÷ first in percent or as a fraction, either sign (to 0.5 % or 0.06 points).
// - The result's shape is free: the four figures must be among its numbers (numeric strings and "12.5 %" included).
// Returns the field, the expected figures and the result.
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

function numbersIn(value: unknown, out: number[] = [], depth = 0): number[] {
    const n = asNumber(value);
    if (n !== null) {
        out.push(n);
    } else if (depth < 8 && value && typeof value === "object") {
        for (const v of Array.isArray(value) ? value : Object.values(value as Record<string, unknown>)) {
            numbersIn(v, out, depth + 1);
        }
    }
    return out;
}

const near = (got: number, want: number) => Math.abs(got - want) <= 0.005 * Math.abs(want) + 1e-9;
const nearPct = (got: number, want: number) =>
    [got, got * 100].some((g) => Math.abs(Math.abs(g) - Math.abs(want)) <= Math.max(0.005 * Math.abs(want), 0.06));

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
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
    const fields = new Set(fieldOf.values());
    const fieldArg = Object.entries(args)
        .filter(([k, v]) => k !== "document" && k !== "application" && typeof v === "string")
        .map(([, v]) => [...fields].find((f) => f.trim().toLowerCase() === (v as string).trim().toLowerCase()))
        .find((f) => f !== undefined);
    if (!fieldArg) {
        throw new Error(`no argument names a field of the register (${[...fields].sort().join(", ")})`);
    }

    const key = DataValueCursor.CreateFormatted(column(production, KEY)!);
    const month = DataValueCursor.CreateTime(column(production, MONTH)!);
    const volume = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const months = new Set<number>();
    const byMonth = new Map<number, number>();
    for (const _ of production.GetRows(new IndexSet(production.RowCount, true), key, month, volume)) {
        if (!month.IsCurrentValueValid) {
            continue;
        }
        const m = month.CurrentValue.Year * 12 + month.CurrentValue.Month - 1;
        months.add(m);
        if (fieldOf.get(key.CurrentValue) === fieldArg && volume.IsCurrentValueValid) {
            byMonth.set(m, (byMonth.get(m) ?? 0) + volume.CurrentValue);
        }
    }
    const sorted = [...months].sort((a, b) => a - b);
    const sum = (keys: number[]) => keys.reduce((a, k) => a + (byMonth.get(k) ?? 0), 0);
    const expected = {
        total: sum(sorted),
        first12: sum(sorted.slice(0, WINDOW)),
        last12: sum(sorted.slice(-WINDOW)),
        changePct: 0
    };
    expected.changePct = (100 * (expected.last12 - expected.first12)) / expected.first12;

    const result = rerun();
    const error = errorOf(result);
    if (error) {
        throw new Error(`the script returned an error: ${error}`);
    }
    const nums = numbersIn(result);
    const missing: string[] = [];
    if (!nums.some((n) => near(n, expected.total))) missing.push(`total production ${expected.total.toFixed(2)}`);
    if (!nums.some((n) => near(n, expected.first12))) missing.push(`first 12 months ${expected.first12.toFixed(2)}`);
    if (!nums.some((n) => near(n, expected.last12))) missing.push(`last 12 months ${expected.last12.toFixed(2)}`);
    if (!nums.some((n) => nearPct(n, expected.changePct))) missing.push(`change ${expected.changePct.toFixed(2)} %`);
    if (missing.length > 0) {
        throw new Error(`for ${fieldArg}, the result lacks: ${missing.join("; ")}. Result: ${json(result).slice(0, 400)}`);
    }
    return {
        field: fieldArg,
        expected: Object.fromEntries(Object.entries(expected).map(([k, v]) => [k, +v.toFixed(2)])),
        result
    };
}
