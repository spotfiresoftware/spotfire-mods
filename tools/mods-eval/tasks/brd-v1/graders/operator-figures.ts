// mods-eval grader for brd-v1/brd-operator-two-tables (R1–R3): replays the agent's read-only script, runs it again
// with the same arguments, and checks that its result gives, for the year it was run with, each operator's production,
// operating cost and share of production, computed here from the raw rows of the ADS fixture: the production rows
// (production_cost: asset_id, month, volume_boe, opex_usd) whose month falls in that calendar year, joined to the asset
// register (assets: asset_id, operator) by asset_id.
// - The year: an argument whose value is a year of the data (a number, or a string such as "2024"); else the common
//   year of the date-like string arguments ("2024-01-01" … "2024-12-31"). Each candidate is tried.
// - Production: Σ volume_boe (a blank volume adds nothing). Operating cost: Σ opex_usd of the same rows, with or
//   without the rows whose volume is blank (both pass; they differ in 2022 for the operators of A-004, A-012, A-025,
//   A-034). Share: the operator's production over all operators' production, in percent or as a fraction.
// - The result's shape is free: a record of an operator is an array or object holding the operator's name as one of
//   its values (or an object property named after the operator); its numbers (two levels deep, numeric strings and
//   "12.5 %" included) must contain the production and the cost (0.5 %) and the share (0.5 % or 0.06 points).
// Returns the year, the figures it expected and the result.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const KEY = "asset_id";
const OPERATOR = "operator";
const MONTH = "month";
const VOLUME = "volume_boe";
const COST = "opex_usd";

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

function tables(document: Spotfire.Dxp.Application.Document): { production: DataTable; register: DataTable } {
    const all = Array.from(document.Data.Tables);
    const production = all.find((t) => column(t, KEY) && column(t, MONTH) && column(t, VOLUME) && column(t, COST));
    const register = all.find((t) => column(t, KEY) && column(t, OPERATOR));
    if (!production || !register) {
        throw new Error(`the fixture's tables were not found: a table with ${KEY}, ${MONTH}, ${VOLUME}, ${COST} and one with ${KEY}, ${OPERATOR}`);
    }
    return { production, register };
}

function yearsOf(production: DataTable): Set<number> {
    const month = DataValueCursor.CreateTime(column(production, MONTH)!);
    const years = new Set<number>();
    for (const _ of production.GetRows(new IndexSet(production.RowCount, true), month)) {
        if (month.IsCurrentValueValid) {
            years.add(month.CurrentValue.Year);
        }
    }
    return years;
}

/** The years the arguments ask for: a year-valued argument, else the common year of the date-like arguments. */
function yearArgs(args: Args, years: Set<number>): number[] {
    const out: number[] = [];
    const dates = new Set<number>();
    for (const [k, v] of Object.entries(args)) {
        if (k === "document" || k === "application") {
            continue;
        }
        const text = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
        if (/^\d{4}$/.test(text) && years.has(Number(text))) {
            out.push(Number(text));
        } else if (/^\d{4}-\d{2}-\d{2}/.test(text) && years.has(Number(text.slice(0, 4)))) {
            dates.add(Number(text.slice(0, 4)));
        }
    }
    if (out.length === 0 && dates.size === 1) {
        out.push([...dates][0]!);
    }
    return out;
}

interface Expected {
    volume: number;
    cost: number;
    costReported: number;
    share: number;
}

function truth(production: DataTable, register: DataTable, year: number): Map<string, Expected> {
    const operatorOf = new Map<string, string>();
    const rk = DataValueCursor.CreateFormatted(column(register, KEY)!);
    const op = DataValueCursor.CreateFormatted(column(register, OPERATOR)!);
    for (const _ of register.GetRows(new IndexSet(register.RowCount, true), rk, op)) {
        if (rk.IsCurrentValueValid && op.IsCurrentValueValid) {
            operatorOf.set(rk.CurrentValue, op.CurrentValue);
        }
    }
    const key = DataValueCursor.CreateFormatted(column(production, KEY)!);
    const month = DataValueCursor.CreateTime(column(production, MONTH)!);
    const volume = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const cost = DataValueCursor.CreateNumeric(column(production, COST)!);
    const sums = new Map<string, Expected>();
    for (const _ of production.GetRows(new IndexSet(production.RowCount, true), key, month, volume, cost)) {
        if (!month.IsCurrentValueValid || month.CurrentValue.Year !== year) {
            continue;
        }
        const name = operatorOf.get(key.CurrentValue);
        if (name === undefined) {
            continue;
        }
        const s = sums.get(name) ?? { volume: 0, cost: 0, costReported: 0, share: 0 };
        const c = cost.IsCurrentValueValid ? cost.CurrentValue : 0;
        s.cost += c;
        if (volume.IsCurrentValueValid) {
            s.volume += volume.CurrentValue;
            s.costReported += c;
        }
        sums.set(name, s);
    }
    const total = [...sums.values()].reduce((a, s) => a + s.volume, 0);
    for (const s of sums.values()) {
        s.share = total > 0 ? (100 * s.volume) / total : 0;
    }
    return sums;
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

/** Records by name: arrays and objects holding a name as a direct value, and object properties named by it. */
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

const near = (got: number, want: number) => Math.abs(got - want) <= 0.005 * Math.abs(want) + 1e-9;
const nearShare = (got: number, want: number) =>
    [got, got * 100].some((g) => Math.abs(g - want) <= Math.max(0.005 * Math.abs(want), 0.06));

function check(result: unknown, expected: Map<string, Expected>): string[] {
    const found = records(result);
    const problems: string[] = [];
    for (const [operator, e] of expected) {
        const candidates = found.get(operator.toLowerCase()) ?? [];
        if (candidates.length === 0) {
            problems.push(`${operator}: not in the result`);
            continue;
        }
        const ok = candidates.some(
            (nums) => nums.some((n) => near(n, e.volume)) && nums.some((n) => near(n, e.cost) || near(n, e.costReported)) && nums.some((n) => nearShare(n, e.share))
        );
        if (!ok) {
            const nums = candidates[0]!.slice(0, 8).join(", ");
            problems.push(`${operator}: expected production ${e.volume.toFixed(2)}, operating cost ${e.cost.toFixed(2)}, share ${e.share.toFixed(2)} %; its record has ${nums || "no numbers"}`);
        }
    }
    return problems;
}

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const { production, register } = tables(document);
    const years = yearsOf(production);
    const candidates = yearArgs(args, years);
    if (candidates.length === 0) {
        throw new Error(
            `no argument gives a year of the data (${[...years].sort().join(", ")}): the arguments were ${json(
                Object.fromEntries(Object.entries(args).filter(([k, v]) => k !== "document" && k !== "application" && (typeof v === "string" || typeof v === "number")))
            )}`
        );
    }
    const result = rerun();
    const error = errorOf(result);
    if (error) {
        throw new Error(`the script returned an error: ${error}`);
    }
    const seen: string[] = [];
    for (const year of candidates) {
        const expected = truth(production, register, year);
        const problems = check(result, expected);
        if (problems.length === 0) {
            return {
                year,
                expected: Object.fromEntries([...expected].map(([o, e]) => [o, { production: +e.volume.toFixed(2), operatingCost: +e.cost.toFixed(2), sharePct: +e.share.toFixed(2) }])),
                result
            };
        }
        seen.push(`${year}: ${problems.join("; ")}`);
    }
    throw new Error(`the result does not give each operator's figures: ${seen.join(" | ")}. Result: ${json(result).slice(0, 400)}`);
}
