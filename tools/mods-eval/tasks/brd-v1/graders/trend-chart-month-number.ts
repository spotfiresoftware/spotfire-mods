// mods-eval grader for brd-v1/brd-field-trend-grain (R1, R6, "reshaped data"), on the agent's action script: the line
// chart works whether the month is a date or a month number. Inside the replay's transaction (rolled back afterwards)
// it runs the script again as it was called, and finds a line chart (on any table; the fixture's production table is
// production_cost) whose X axis uses the month column it was given and which has one line per asset (its color or line-by axis reads
// [asset_id]). Then it hides that month column by renaming it to a name nothing refers to, runs the script with the
// month role mapped to the other shape of the same month (month, a date <-> month_index, an integer 1..60; as in
// month-number-reshape.ts), and finds such a line chart again, now with an X axis on the new month column.
// - The month argument is found by value (a string whose whole value is month or month_index, or a DataColumn of that
//   name); given month, the date is hidden and month_index used (the shape the request is about), and the reverse.
// - It fails when the script throws or returns { error } with the month number, or when no line chart's X axis uses
//   the new column (a chart still on the hidden date, or none).
// Returns the chart's axes before and after.
import { LineChart } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const DATE = "month";
const NUMBER = "month_index";
const ASSET = "asset_id";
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

function json(value: unknown): string {
    try {
        return JSON.stringify(value) ?? "";
    } catch {
        return String(value);
    }
}

function mentions(expression: string, name: string): boolean {
    return expression.toLowerCase().includes(`[${name.toLowerCase()}]`);
}

interface Seen {
    where: string;
    x: string;
    color: string;
    lineBy: string;
}

function lineCharts(document: Spotfire.Dxp.Application.Document): Seen[] {
    const out: Seen[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const chart = visual.As(LineChart);
            const table = chart?.Data.DataTableReference;
            if (!chart || !table) {
                continue;
            }
            out.push({
                where: `"${visual.Title}" on "${page.Title}"`,
                x: String(chart.XAxis.Expression ?? ""),
                color: String(chart.ColorAxis.Expression ?? ""),
                lineBy: String(chart.LineByAxis.Expression ?? "")
            });
        }
    }
    return out;
}

/** The line chart whose X axis uses the month column and that has a line per asset, or why there is none. */
function find(charts: Seen[], month: string): Seen | string {
    const fit = charts.find((c) => mentions(c.x, month) && (mentions(c.color, ASSET) || mentions(c.lineBy, ASSET)));
    if (fit) {
        return fit;
    }
    return charts.length === 0
        ? "there is no line chart"
        : `no line chart has an X axis on [${month}] and a line per asset (color or line by [${ASSET}]): ${charts.map((c) => `${c.where}: X ${JSON.stringify(c.x)}, color ${JSON.stringify(c.color)}, line by ${JSON.stringify(c.lineBy)}`).join(" | ")}`;
}

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const production = Array.from(document.Data.Tables).find((t) => column(t, DATE) && column(t, NUMBER) && column(t, ASSET));
    if (!production) {
        throw new Error(`no table with ${ASSET}, ${DATE} and ${NUMBER} was found`);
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
        throw new Error(`no argument names the month column (${DATE} or ${NUMBER}): ${json(Object.fromEntries(parameters.filter(([, v]) => typeof v === "string")))}`);
    }
    const [from, to, given] = toNumber ? [DATE, NUMBER, dateArgs] : [NUMBER, DATE, numberArgs];

    const first = rerun();
    const firstError = errorOf(first);
    if (firstError) {
        throw new Error(`running the script again with the same arguments returned an error: ${firstError}`);
    }
    const before = find(lineCharts(document), from);
    if (typeof before === "string") {
        throw new Error(`as called: ${before}`);
    }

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
    const what = `the ${toNumber ? "date" : "month number"} column ${from} hidden (renamed ${hidden}), the month given as ${to}`;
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
    const after = find(lineCharts(document), to);
    if (typeof after === "string") {
        throw new Error(`with ${what}: ${after}`);
    }
    return { reshape: what, before, after, result };
}
