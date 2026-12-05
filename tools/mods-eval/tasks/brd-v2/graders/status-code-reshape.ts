// mods-eval grader for brd-v2/brd2-producing-fields ("the register gives the status as a short code"): the other
// business units' registers write the asset's status as a code (P producing, SI shut in, UC under contract) where the
// ADS fixture's register spells it out (assets.status: Producing, Shut-in, Under contract). Inside the replay's
// transaction (rolled back afterwards) it runs the agent's script twice as it was called, to see which numbers of the
// result are stable; then hides the status column the script was given by renaming it to a name nothing refers to,
// adds a calculated column status_code with the codes of the same statuses, and runs the script again with the status
// role mapped to the codes. The stable figures must come out the same, without an error.
// - The status argument is found by value: a string argument whose whole value is status, a DataColumn argument of
//   that name, or an expression argument naming [status]. None: it fails (no status role: the script reads the status
//   column by its name).
// - The argument becomes status_code (the column object for a DataColumn argument; [status_code] in an expression).
//   Every status value in the arguments becomes its code: a string argument whose whole value is a status (Producing),
//   a list of statuses ("Shut-in, Under contract"), an array of them, or a quoted status in an expression
//   ([status] = "Producing"). The comparison is without case. A script that compares the status with a value of its
//   own (e.g. "Producing" in the code) finds no producing asset among the codes, and fails.
// - Compared: the numbers that were the same in both runs as called; in their keys a status or code (an object keyed
//   by Producing and by P) counts as the same key. Numbers of an action script's result are compared the same way; an
//   action script with no numbers passes when it runs without an error.
// Returns the hidden column, the overrides and both results.
import { DataColumn, DataTable } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const STATUS = "status";
const CODE_COLUMN = "status_code";
const HIDDEN = "mods_eval_hidden_status";
const CODES: [string, string][] = [
    ["Producing", "P"],
    ["Shut-in", "SI"],
    ["Under contract", "UC"]
];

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

const codeOf = (value: string): string | null => {
    const v = value.trim().toLowerCase();
    return CODES.find(([label]) => label.toLowerCase() === v)?.[1] ?? null;
};

/** A key segment: a status or its code reads as the status. */
function canonical(segment: string): string {
    const s = segment.trim().toLowerCase();
    const hit = CODES.find(([label, code]) => label.toLowerCase() === s || code.toLowerCase() === s);
    return hit ? `<${hit[0]}>` : segment;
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
            const key = canonical(k);
            numbers(v, prefix ? `${prefix}.${key}` : key, out, depth + 1);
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

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));

/** A string argument with the status values replaced by their codes, or null when it holds none. */
function recoded(value: string, statusRef: RegExp, codeColumn: string): string | null {
    const whole = codeOf(value);
    if (whole) {
        return whole;
    }
    const items = value.split(/\s*[,;|]\s*/).filter((s) => s.trim() !== "");
    if (items.length > 1 && items.every((s) => codeOf(s))) {
        const separator = value.match(/\s*[,;|]\s*/)![0];
        return items.map((s) => codeOf(s)!).join(separator);
    }
    if (statusRef.test(value)) {
        let text = value.replace(new RegExp(statusRef.source, "gi"), `[${codeColumn}]`);
        for (const [label, code] of CODES) {
            text = text.replace(new RegExp(`(["'])${escapeRe(label)}\\1`, "gi"), (_m, q: string) => `${q}${code}${q}`);
        }
        return text;
    }
    return null;
}

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const register = Array.from(document.Data.Tables).find((t) => column(t, STATUS));
    if (!register) {
        throw new Error(`no table with a ${STATUS} column was found`);
    }
    const parameters = Object.entries(args).filter(([k]) => k !== "document" && k !== "application");
    const statusRef = new RegExp(`\\[\\s*${escapeRe(STATUS)}\\s*\\]`, "i");
    const statusStrings = parameters.filter(([, v]) => typeof v === "string" && v.trim().toLowerCase() === STATUS).map(([k]) => k);
    const statusColumns = parameters.filter(([, v]) => isColumn(v) && String((v as DataColumn).Name).toLowerCase() === STATUS).map(([k]) => k);
    const expressions = parameters.filter(([, v]) => typeof v === "string" && statusRef.test(v)).map(([k]) => k);
    if (statusStrings.length + statusColumns.length + expressions.length === 0) {
        throw new Error(
            `no argument names the status column (${STATUS}): the script must take the status as a parameter. Its string arguments: ${json(Object.fromEntries(parameters.filter(([, v]) => typeof v === "string")))}`
        );
    }

    const first = rerun();
    const firstError = errorOf(first);
    if (firstError) {
        throw new Error(`running the script again with the same arguments returned an error, so the codes can't be judged: ${firstError}`);
    }
    const a = numbers(first);
    const b = numbers(rerun());
    const stable = Object.keys(a).filter((k) => k in b && same(a[k]!, b[k]!));

    let hidden = HIDDEN;
    for (let i = 2; column(register, hidden); i++) {
        hidden = `${HIDDEN}${i}`;
    }
    let codeColumn = CODE_COLUMN;
    for (let i = 2; column(register, codeColumn); i++) {
        codeColumn = `${CODE_COLUMN}${i}`;
    }
    column(register, STATUS)!.Name = hidden;
    const source = `[${hidden.replace(/]/g, "]]")}]`;
    const expression = `case ${source} ${CODES.map(([label, code]) => `when "${label}" then "${code}"`).join(" ")} else ${source} end`;
    const codes = register.Columns.AddCalculatedColumn(codeColumn, expression);

    const overrides: Args = {};
    for (const [arg, value] of parameters) {
        if (statusStrings.includes(arg)) {
            overrides[arg] = codeColumn;
        } else if (statusColumns.includes(arg)) {
            overrides[arg] = codes;
        } else if (typeof value === "string") {
            const next = recoded(value, statusRef, codeColumn);
            if (next !== null && next !== value) {
                overrides[arg] = next;
            }
        } else if (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "string" && codeOf(v))) {
            overrides[arg] = value.map((v) => codeOf(v as string));
        }
    }
    const what = `the status column ${STATUS} hidden (renamed ${hidden}), the status given as codes in ${codeColumn} (${CODES.map(([l, c]) => `${c} = ${l}`).join(", ")})`;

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
        overrides: Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, isColumn(v) ? codeColumn : v])),
        compared: stable.length,
        first,
        reshaped: result
    };
}
