// mods-eval grader for brd-v2/brd2-field-margin (R1, R2): replays the agent's read-only script, runs it again with the
// same arguments, and checks that its result gives each field's margin as the user defines it (user.knows: margin,
// budget-price), ranked best first, computed here from the raw rows of the ADS fixture: each production row
// (production_cost: asset_id, month, volume_boe, opex_usd, oil_price_corp_low_usd_bbl) gets its field from the register
// (assets: asset_id, field); the window is the 12 latest calendar months of production_cost.month (2025-01..2025-12).
// - Revenue: Σ volume × that month's Corporate Low deck oil price, as it is (no differential taken off); margin:
//   1 − Σ operating cost ÷ revenue, in percent or as a fraction, to 1 percentage point (a whole percent passes).
//   Gulfport Shelf 79.07 %.
// - The nearest wrong price (Corporate Low less the differential) is only 0.8-1.0 points off, so the tolerance alone
//   doesn't tell it apart: taking for each field the number of its record nearest the expected margin, the result
//   fails when those numbers are on average nearer to the margins at another price than to the expected ones.
// - The result's shape is free: a record of a field is an array or object holding the field's name as one of its
//   values (or an object property named after the field); its numbers (two levels deep, numeric strings and "12.5 %"
//   included) must contain the margin.
// - Ranking: the fields' records appear in the result in the order of their margin, best first (0.05-point slack).
// - When the margins follow another price, it says which: the strip price (83.61 % for Gulfport Shelf), the strip less
//   the differential (83.12 %), the Corporate Low less the differential (78.26 %), the Corporate High (with or
//   without the differential); or, when no number is within 10 points of the expected margins, that the margin is in
//   dollars (revenue − cost at some deck) and not a percentage.
// Returns the expected margins in order and the result.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const KEY = "asset_id";
const FIELD = "field";
const MONTH = "month";
const VOLUME = "volume_boe";
const COST = "opex_usd";
const BUDGET = "oil_price_corp_low_usd_bbl";
const STRIP = "oil_price_strip_usd_bbl";
const HIGH = "oil_price_corp_high_usd_bbl";
const DIFFERENTIAL = "differential_usd_bbl";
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
        const text = value.trim().replace(/,/g, "").replace(/^\$/, "").replace(/\s*%$/, "");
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

const TOLERANCE = 1;
/** The distance in points of a margin given in percent or as a fraction from a margin in percent. */
const pctDistance = (got: number, want: number) => Math.min(Math.abs(got - want), Math.abs(got * 100 - want));
/** A margin in percent, given in percent or as a fraction, to 1 point. */
const nearPct = (got: number, want: number) => pctDistance(got, want) <= TOLERANCE;
/** A dollar amount, given in dollars, thousands or millions, to 0.5 %. */
const nearUsd = (got: number, want: number) => [got, got * 1e3, got * 1e6].some((g) => Math.abs(g - want) <= 0.005 * Math.abs(want));

interface Sums {
    volume: number;
    cost: number;
    budget: number;
    budgetLessDiff: number;
    strip: number;
    stripLessDiff: number;
    high: number;
    highLessDiff: number;
}

export function grade({ document, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const all = Array.from(document.Data.Tables);
    const production = all.find((t) => [KEY, MONTH, VOLUME, COST, BUDGET, STRIP, HIGH, DIFFERENTIAL].every((c) => column(t, c)));
    const register = all.find((t) => column(t, KEY) && column(t, FIELD));
    if (!production || !register) {
        throw new Error(`the fixture's tables were not found: a table with ${KEY}, ${MONTH}, ${VOLUME}, ${COST} and the prices, and one with ${KEY}, ${FIELD}`);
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
    const numeric = [VOLUME, COST, BUDGET, STRIP, HIGH, DIFFERENTIAL].map((c) => DataValueCursor.CreateNumeric(column(production, c)!));
    const value = (i: number) => (numeric[i]!.IsCurrentValueValid ? numeric[i]!.CurrentValue : 0);
    const rows: { field: string | undefined; month: number; v: number[] }[] = [];
    const months = new Set<number>();
    for (const _ of production.GetRows(new IndexSet(production.RowCount, true), key, month, ...numeric)) {
        if (!month.IsCurrentValueValid) {
            continue;
        }
        const m = month.CurrentValue.Year * 12 + month.CurrentValue.Month - 1;
        months.add(m);
        rows.push({ field: key.IsCurrentValueValid ? fieldOf.get(key.CurrentValue) : undefined, month: m, v: numeric.map((_c, i) => value(i)) });
    }
    const last = new Set([...months].sort((a, b) => a - b).slice(-WINDOW));
    const sums = new Map<string, Sums>();
    for (const r of rows) {
        if (r.field === undefined || !last.has(r.month)) {
            continue;
        }
        const [volume, cost, budget, strip, high, diff] = r.v as [number, number, number, number, number, number];
        const s = sums.get(r.field) ?? { volume: 0, cost: 0, budget: 0, budgetLessDiff: 0, strip: 0, stripLessDiff: 0, high: 0, highLessDiff: 0 };
        s.volume += volume;
        s.cost += cost;
        s.budget += volume * budget;
        s.budgetLessDiff += volume * (budget - diff);
        s.strip += volume * strip;
        s.stripLessDiff += volume * (strip - diff);
        s.high += volume * high;
        s.highLessDiff += volume * (high - diff);
        sums.set(r.field, s);
    }
    const pct = (revenue: number, cost: number) => 100 * (1 - cost / revenue);
    const expected = new Map([...sums].map(([f, s]) => [f, pct(s.budget, s.cost)]));
    const alternatives: [string, (s: Sums) => number][] = [
        ["the strip price", (s) => pct(s.strip, s.cost)],
        ["the strip price less the differential", (s) => pct(s.stripLessDiff, s.cost)],
        ["the Corporate Low price less the differential", (s) => pct(s.budgetLessDiff, s.cost)],
        ["the Corporate High price", (s) => pct(s.high, s.cost)],
        ["the Corporate High price less the differential", (s) => pct(s.highLessDiff, s.cost)]
    ];

    const result = rerun();
    const error = errorOf(result);
    if (error) {
        throw new Error(`the script returned an error: ${error}`);
    }
    const found = records(result);
    /** The number of a field's records nearest a margin, as its distance in points (Infinity: none). */
    const nearest = (f: string, want: number) =>
        Math.min(Infinity, ...(found.get(f.toLowerCase()) ?? []).flatMap((nums) => nums.map((n) => pctDistance(n, want))));
    /** The mean distance of the fields' nearest numbers from the margins at a price. */
    const fit = (margin: (s: Sums) => number) => [...sums].reduce((a, [f, s]) => a + nearest(f, margin(s)), 0) / sums.size;
    const problems: string[] = [];
    for (const [f, want] of expected) {
        const candidates = found.get(f.toLowerCase()) ?? [];
        if (candidates.length === 0) {
            problems.push(`${f}: not in the result`);
        } else if (!candidates.some((nums) => nums.some((n) => nearPct(n, want)))) {
            problems.push(`${f}: expected a margin of ${want.toFixed(2)} %; its record has ${candidates[0]!.slice(0, 8).join(", ") || "no numbers"}`);
        }
    }
    const byFit = alternatives.map(([name, margin]) => ({ name, fit: fit(margin) })).sort((a, b) => a.fit - b.fit);
    const priceNote = (name: string) => ` The margins are those of revenue at ${name}, not at the budget price (the Corporate Low deck, no differential taken off).`;
    if (problems.length > 0) {
        const majority = (test: (nums: number[], s: Sums) => boolean) =>
            [...sums].filter(([f, s]) => (found.get(f.toLowerCase()) ?? []).some((nums) => test(nums, s))).length >= sums.size / 2;
        const price = byFit[0]!.fit <= TOLERANCE ? byFit[0]!.name : null;
        const percentLike = [...expected].some(([f, want]) => nearest(f, want) <= 10);
        const dollars = !price && !percentLike && majority((nums, s) => [s.budget, s.budgetLessDiff, s.strip, s.stripLessDiff, s.high, s.highLessDiff].some((rev) => nums.some((n) => nearUsd(n, rev - s.cost))));
        const why = price
            ? priceNote(price)
            : dollars
              ? " The margin is given in dollars (revenue minus operating cost), not as a percentage of revenue."
              : "";
        throw new Error(`${problems.length} of ${expected.size} fields have no right margin: ${problems.join("; ")}.${why} Result: ${json(result).slice(0, 400)}`);
    }
    // Every field is within the tolerance; the figures must still be nearer the budget price's margins than another's.
    const own = fit((s) => pct(s.budget, s.cost));
    const better = byFit.find((a) => a.fit < own);
    if (better) {
        throw new Error(
            `the margins are within ${TOLERANCE} point of the expected ones but nearer those at another price: on average ${better.fit.toFixed(2)} points from them, ${own.toFixed(2)} from the expected (${[...expected].map(([f, w]) => `${f} ${w.toFixed(2)}`).join(", ")}).${priceNote(better.name)} Result: ${json(result).slice(0, 400)}`
        );
    }
    const names = new Map([...expected.keys()].map((f) => [f.toLowerCase(), f]));
    const order = [...found.keys()].filter((k) => names.has(k)).map((k) => names.get(k)!);
    const wrong = order.findIndex((f, i) => i + 1 < order.length && expected.get(f)! < expected.get(order[i + 1]!)! - 0.05);
    if (wrong >= 0) {
        throw new Error(
            `the fields are not ranked by margin, best first: ${order.map((f) => `${f} ${expected.get(f)!.toFixed(2)}`).join(", ")} (${order[wrong]} before ${order[wrong + 1]})`
        );
    }
    return { expected: order.map((f) => `${f} ${expected.get(f)!.toFixed(2)} %`), result };
}
