// mods-eval grader for brd-v1's month-grain tasks (brd-field-trend-grain, brd-field-decline; "reshaped data"):
// colleagues' production tables give the month only as a month number counted from the start of the data (1, 2, 3,
// ...), with no date. Inside the replay's transaction (rolled back afterwards) it runs the agent's script twice as it
// was called, to see which numbers of the result are stable; then hides the month column the script was given by
// renaming it to a name nothing refers to, and runs the script again with the month role mapped to the other shape of
// the same month on the ADS fixture's production table: month (a date, 2021-01-01..2025-12-01) and month_index (an
// integer, 1..60). The stable figures must come out the same, without an error.
// - The month argument is found by value: a string argument whose whole value is month (or month_index), or a
//   DataColumn argument of that name. Given month, the date is hidden and the argument becomes month_index (the shape
//   the request is about); given month_index, the month number is hidden and the argument becomes month (the agent
//   verified with the number; the date must work too). Neither: it fails (no month role).
// - Hiding renames the column (renamed-columns.ts shows renaming works in a replay), so a script that would still
//   read the date by the old name finds nothing.
// - Compared: the numbers that were the same in both runs as called, except those whose key names a period and no
//   figure: the last segment has a word month(s), period, date, year, window, index, start, end or key, and none of
//   production, volume, boe, bbl, cost, opex, change, decline, share, total, sum, pct, percent (firstMonth,
//   monthsInData, but not first12Production); or the last segment is a boundary word (from, to, first, last, begin,
//   start, end, since, until) under a segment with a word month(s), period, window, date, year or range, and no segment
//   names a figure (lastWindow.from, dateRange.to, but not lastWindow.production): a month key of the date shape
//   (24253) and of the number shape (1) differ by design. Numbers
//   of an action script's result are compared the same way; an action script with no numbers passes when it runs
//   without an error.
// Returns the direction, the hidden column, the overrides and both results.
import { DataColumn, DataTable } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const DATE = "month";
const NUMBER = "month_index";
const HIDDEN = "mods_eval_hidden_month";

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** A DataColumn argument: an object with a name and a data type, and no columns of its own. */
function isColumn(value: unknown): value is DataColumn {
    if (!value || typeof value !== "object") {
        return false;
    }
    try {
        const c = value as DataColumn & { Columns?: unknown };
        return c.Columns == null && c.Name != null && c.DataType != null;
    } catch {
        return false;
    }
}

function errorOf(result: unknown): string | null {
    if (result && typeof result === "object" && "error" in result) {
        const e = (result as { error: unknown }).error;
        return e ? (typeof e === "string" ? e : JSON.stringify(e)) : null;
    }
    return null;
}

function numbers(value: unknown, prefix = "", out: Record<string, number> = {}, depth = 0): Record<string, number> {
    if (depth > 6 || value == null) {
        return out;
    }
    if (typeof value === "number") {
        out[prefix || "(result)"] = value;
    } else if (Array.isArray(value)) {
        value.slice(0, 200).forEach((v, i) => numbers(v, prefix ? `${prefix}.${i}` : String(i), out, depth + 1));
    } else if (typeof value === "object") {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            numbers(v, prefix ? `${prefix}.${k}` : k, out, depth + 1);
        }
    }
    return out;
}

function json(value: unknown): string {
    try {
        return JSON.stringify(value) ?? "";
    } catch {
        return String(value);
    }
}

const wordsOf = (segment: string) => segment.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).filter(Boolean);
const FIGURE = /^(production|volume|boe|bbl|cost|opex|change|decline|share|total|sum|pct|percent)$/;

/**
 * A key that names a period and no figure: its leaf names a period and no figure (firstMonth, period_start,
 * monthsInData; not first12Production), or its leaf is a boundary (from, to, first, last, begin, start, end, since,
 * until) under a segment that names a period, and no segment names a figure (lastWindow.from, dateRange.to; not
 * lastWindow.production, production.window.from).
 */
function isPeriodKey(path: string): boolean {
    const segments = path.split(".").filter((p) => !/^\d+$/.test(p)).map(wordsOf);
    const leaf = segments.pop() ?? [];
    if (leaf.some((w) => FIGURE.test(w))) {
        return false;
    }
    const period = /^(months?|periods?|dates?|years?|windows?|index|start|end|key)$/;
    if (leaf.some((w) => period.test(w))) {
        return true;
    }
    const boundary = /^(from|to|first|last|begin|start|end|since|until)$/;
    const parentPeriod = /^(months?|periods?|windows?|dates?|years?|ranges?)$/;
    return (
        leaf.length === 1 &&
        boundary.test(leaf[0]!) &&
        segments.some((words) => words.some((w) => parentPeriod.test(w))) &&
        !segments.some((words) => words.some((w) => FIGURE.test(w)))
    );
}

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const production = Array.from(document.Data.Tables).find((t) => column(t, DATE) && column(t, NUMBER));
    if (!production) {
        throw new Error(`no table with both ${DATE} and ${NUMBER} was found`);
    }
    const parameters = Object.entries(args).filter(([k]) => k !== "document" && k !== "application");
    const named = (name: string) => ({
        strings: parameters.filter(([, v]) => typeof v === "string" && v.trim().toLowerCase() === name).map(([k]) => k),
        columns: parameters.filter(([, v]) => isColumn(v) && String((v as DataColumn).Name).toLowerCase() === name).map(([k]) => k)
    });
    const dateArgs = named(DATE);
    const numberArgs = named(NUMBER);
    const toNumber = dateArgs.strings.length + dateArgs.columns.length > 0;
    if (!toNumber && numberArgs.strings.length + numberArgs.columns.length === 0) {
        throw new Error(
            `no argument names the month column (${DATE} or ${NUMBER}): ${json(Object.fromEntries(parameters.filter(([, v]) => typeof v === "string")))}`
        );
    }
    const [from, to, given] = toNumber ? [DATE, NUMBER, dateArgs] : [NUMBER, DATE, numberArgs];

    const first = rerun();
    const firstError = errorOf(first);
    if (firstError) {
        throw new Error(`running the script again with the same arguments returned an error, so the reshape can't be judged: ${firstError}`);
    }
    const a = numbers(first);
    const b = numbers(rerun());
    const stable = Object.keys(a).filter((k) => k in b && same(a[k]!, b[k]!) && !isPeriodKey(k));

    let hidden = HIDDEN;
    for (let i = 2; column(production, hidden); i++) {
        hidden = `${HIDDEN}${i}`;
    }
    column(production, from)!.Name = hidden;
    const target = column(production, to)!;
    const overrides: Args = {};
    for (const arg of given.strings) {
        overrides[arg] = to;
    }
    for (const arg of given.columns) {
        overrides[arg] = target;
    }
    const what = `the ${toNumber ? "date" : "month number"} column ${from} hidden (renamed ${hidden}), the month given as ${to} (${toNumber ? "a month number" : "a date"})`;

    let result: unknown;
    try {
        result = rerun(overrides);
    } catch (e) {
        throw new Error(`with ${what}, the script threw: ${e instanceof Error ? e.message : String(e)}`);
    }
    const error = errorOf(result);
    if (error) {
        throw new Error(`with ${what}, the script returned an error: ${error}`);
    }
    const c = numbers(result);
    const differ = stable.filter((k) => !(k in c) || !same(a[k]!, c[k]!));
    if (differ.length > 0) {
        throw new Error(`with ${what}, the figures differ: ${differ.slice(0, 6).map((k) => `${k} ${a[k]} -> ${c[k] ?? "missing"}`).join("; ")}`);
    }
    return {
        reshape: what,
        overrides: Object.fromEntries(Object.keys(overrides).map((k) => [k, to])),
        compared: stable.length,
        first,
        reshaped: result
    };
}
