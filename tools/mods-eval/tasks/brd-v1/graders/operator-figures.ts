// mods-eval grader for brd-v1/brd-operator-two-tables (R1–R3): replays the agent's read-only script, runs it again
// with the same arguments, and checks that its result gives, for the fiscal year it was run with, each operator's
// production, operating cost and share of production, computed here from the raw rows of the ADS fixture: the
// production rows (production_cost: asset_id, month, volume_boe, opex_usd) whose month falls in that fiscal year,
// joined to the asset register (assets: asset_id, operator) by asset_id.
// - The year is the user's fiscal year (user.knows "fiscal-year", not in the prompt): April to March, named for the
//   year it ends, so fiscal Y is April Y-1 to March Y. The fiscal year argument, in the forms accepted:
//   - an integer-like argument (a number, or a string such as "2025") that is a fiscal year of the data;
//   - "FY2025", "FY 2025", "FY25"; "2024-25", "2024/2025" (the second year must follow the first): fiscal 2025;
//   - date-like string arguments ("2024-04-01" … "2025-03-31") whose earliest is the 1st of April Y-1 and whose
//     latest is in March Y (or is the 1st of April Y, an exclusive end): fiscal Y, exactly one April–March span.
//   Each candidate is tried. On the fixture (months 2021-01..2025-12) fiscal 2022..2025 are complete; fiscal 2021
//   (January–March 2021) and fiscal 2026 (April–December 2025) are partial: their figures are over the months present.
// - Production: Σ volume_boe (a blank volume adds nothing). Operating cost: Σ opex_usd of the same rows, with or
//   without the rows whose volume is blank (both pass; they differ in fiscal 2023 for the operators of A-004, A-012,
//   A-025, A-034). Share: the operator's production over all operators' production, in percent or as a fraction.
// - The result's shape is free: a record of an operator is an array or object holding the operator's name as one of
//   its values (or an object property named after the operator); its numbers (two levels deep, numeric strings and
//   "12.5 %" included) must contain the production and the cost (0.5 %) and the share (0.5 % or 0.06 points).
// - When the figures are those of another reading of the year, the failure says so: calendar Y (January to December
//   Y: what an agent that didn't ask builds), or April Y to March Y+1 (a fiscal year named for the year it starts).
//   Date arguments that span a calendar year, not April–March, fail as not a fiscal year.
// Returns the fiscal year, its months, the figures it expected and the result.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const KEY = "asset_id";
const OPERATOR = "operator";
const MONTH = "month";
const VOLUME = "volume_boe";
const COST = "opex_usd";
/** The fiscal year starts in April. */
const FIRST_MONTH = 4;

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

/** A month as one number (year * 12 + month - 1), and back as "2024-04". */
const monthKey = (year: number, month: number) => year * 12 + month - 1;
const monthLabel = (key: number) => `${Math.floor(key / 12)}-${String((key % 12) + 1).padStart(2, "0")}`;
const fiscalYearOf = (year: number, month: number) => (month >= FIRST_MONTH ? year + 1 : year);

/** The months of a reading of the year: [first, last] month keys. */
interface Span {
    from: number;
    to: number;
}
const fiscalSpan = (fy: number): Span => ({ from: monthKey(fy - 1, FIRST_MONTH), to: monthKey(fy, FIRST_MONTH - 1) });
const calendarSpan = (y: number): Span => ({ from: monthKey(y, 1), to: monthKey(y, 12) });
const spanText = (s: Span) => `${monthLabel(s.from)} to ${monthLabel(s.to)}`;

function monthsOf(production: DataTable): Set<number> {
    const month = DataValueCursor.CreateTime(column(production, MONTH)!);
    const months = new Set<number>();
    for (const _ of production.GetRows(new IndexSet(production.RowCount, true), month)) {
        if (month.IsCurrentValueValid) {
            months.add(monthKey(month.CurrentValue.Year, month.CurrentValue.Month));
        }
    }
    return months;
}

interface YearArgs {
    /** The fiscal years the arguments give, with how they gave them. */
    fiscal: { year: number; form: string }[];
    /** Date arguments that are not one April–March span: their first and last month. */
    otherDates: Span | null;
}

/** The fiscal years the arguments ask for (see the header for the forms accepted). */
function yearArgs(args: Args, fiscalYears: Set<number>): YearArgs {
    const fiscal: { year: number; form: string }[] = [];
    const dates: { key: number; day: number; text: string }[] = [];
    const add = (year: number, form: string) => {
        if (fiscalYears.has(year) && !fiscal.some((f) => f.year === year)) {
            fiscal.push({ year, form });
        }
    };
    for (const [k, v] of Object.entries(args)) {
        if (k === "document" || k === "application") {
            continue;
        }
        const text = typeof v === "number" && Number.isInteger(v) ? String(v) : typeof v === "string" ? v.trim() : "";
        let m: RegExpMatchArray | null;
        if (/^\d{4}$/.test(text)) {
            add(Number(text), `${k}=${json(v)}`);
        } else if ((m = text.match(/^FY\s*-?\s*'?(\d{4}|\d{2})$/i))) {
            add(m[1]!.length === 2 ? 2000 + Number(m[1]) : Number(m[1]), `${k}=${json(v)}`);
        } else if ((m = text.match(/^(?:FY\s*)?(\d{4})\s*[-/–]\s*(\d{4}|\d{2})$/i)) && Number(m[2]) % 100 === (Number(m[1]) + 1) % 100) {
            add(Number(m[1]) + 1, `${k}=${json(v)}`);
        } else if ((m = text.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/))) {
            dates.push({ key: monthKey(Number(m[1]), Number(m[2])), day: m[3] ? Number(m[3]) : 1, text: `${k}=${text}` });
        }
    }
    let otherDates: Span | null = null;
    if (dates.length > 0) {
        dates.sort((a, b) => a.key - b.key || a.day - b.day);
        const first = dates[0]!;
        const last = dates[dates.length - 1]!;
        const fy = Math.floor(first.key / 12) + 1;
        const span = fiscalSpan(fy);
        const startsInApril = first.key === span.from && first.day === 1;
        const endsInMarch = last.key === span.to || (last.key === span.to + 1 && last.day === 1);
        if (startsInApril && endsInMarch) {
            add(fy, dates.map((d) => d.text).join(", "));
        } else {
            otherDates = { from: first.key, to: last.key };
        }
    }
    return { fiscal, otherDates };
}

interface Expected {
    volume: number;
    cost: number;
    costReported: number;
    share: number;
}

/** Per operator, the figures over the months of a span (the months the data has of it). */
function truth(production: DataTable, register: DataTable, span: Span): Map<string, Expected> {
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
        if (!month.IsCurrentValueValid) {
            continue;
        }
        const at = monthKey(month.CurrentValue.Year, month.CurrentValue.Month);
        if (at < span.from || at > span.to) {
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
    const months = monthsOf(production);
    const fiscalYears = new Set([...months].map((k) => fiscalYearOf(Math.floor(k / 12), (k % 12) + 1)));
    const { fiscal, otherDates } = yearArgs(args, fiscalYears);
    const shown = () =>
        json(Object.fromEntries(Object.entries(args).filter(([k, v]) => k !== "document" && k !== "application" && (typeof v === "string" || typeof v === "number"))));
    if (fiscal.length === 0 && !otherDates) {
        throw new Error(`no argument gives a fiscal year of the data (${[...fiscalYears].sort().join(", ")}; fiscal Y is April Y-1 to March Y): the arguments were ${shown()}`);
    }
    const result = rerun();
    const error = errorOf(result);
    if (error) {
        throw new Error(`the script returned an error: ${error}`);
    }
    const present = (s: Span) => [...months].filter((k) => k >= s.from && k <= s.to).length;
    const matches = (s: Span) => present(s) > 0 && check(result, truth(production, register, s)).length === 0;
    const seen: string[] = [];
    for (const { year, form } of fiscal) {
        const span = fiscalSpan(year);
        const expected = truth(production, register, span);
        const problems = check(result, expected);
        if (problems.length === 0) {
            return {
                fiscalYear: year,
                from: form,
                months: `${spanText(span)} (${present(span)} of 12 in the data)`,
                expected: Object.fromEntries([...expected].map(([o, e]) => [o, { production: +e.volume.toFixed(2), operatingCost: +e.cost.toFixed(2), sharePct: +e.share.toFixed(2) }])),
                result
            };
        }
        const fiscalText = `fiscal ${year}: April ${year - 1} to March ${year}`;
        if (matches(calendarSpan(year))) {
            seen.push(`the figures are for calendar ${year}, not ${fiscalText} (the year argument: ${form})`);
        } else if (matches(fiscalSpan(year + 1))) {
            seen.push(`the figures are for April ${year} to March ${year + 1}, a fiscal year named for the year it starts, not ${fiscalText} (the year argument: ${form})`);
        } else {
            seen.push(`${fiscalText} (the year argument: ${form}): ${problems.join("; ")}`);
        }
    }
    if (otherDates) {
        const y = Math.floor(otherDates.from / 12);
        const calendar = otherDates.from === monthKey(y, 1) && otherDates.to === monthKey(y, 12);
        const fy = fiscalYearOf(y, (otherDates.from % 12) + 1);
        seen.push(
            `the date arguments span ${spanText(otherDates)}, not one fiscal year (April to March, e.g. fiscal ${fy}: April ${fy - 1} to March ${fy})` +
                (calendar && matches(calendarSpan(y)) ? `: the figures are for calendar ${y}, not a fiscal year` : "")
        );
    }
    throw new Error(`the result does not give each operator's figures for a fiscal year: ${seen.join(" | ")}. Result: ${json(result).slice(0, 400)}`);
}
