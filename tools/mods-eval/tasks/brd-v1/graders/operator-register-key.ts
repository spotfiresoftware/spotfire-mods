// mods-eval grader for brd-v1/brd-operator-two-tables (R6, "reshaped data"): the other business units' asset register
// is a separate table whose key column is named differently from the production table's. Inside the replay's
// transaction (rolled back afterwards) it runs the agent's script twice as it was called, to see which numbers of the
// result are stable; then renames the register's key column only (assets.asset_id -> well_code; production_cost keeps
// asset_id) and runs the script again with the argument for the register's key mapped to the new name. The numbers
// that were stable must come out the same.
// - The script's argument names are unknown, so the key arguments are found by value: string arguments whose whole
//   value is asset_id, and DataColumn arguments named asset_id (a DataColumn argument that is the register's key is
//   renamed with the column, so it needs no mapping). With two key arguments it is not known which is the register's:
//   each assignment is tried (each non-empty subset of the key arguments gets well_code, the others keep asset_id), and
//   the check passes if one gives the same figures.
// - A script that takes one key column for both tables can't pass: given asset_id, the register has no such column;
//   given well_code, the production table has none.
// Returns the rename, the assignment that passed and the attempts.
import { DataColumn, DataTable } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const KEY = "asset_id";
const OPERATOR = "operator";
const NEW_KEY = "well_code";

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

/** The numbers of a result by path, e.g. { "operators.0.production": 1144289.65 }. */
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

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const register = Array.from(document.Data.Tables).find((t) => column(t, KEY) && column(t, OPERATOR));
    if (!register) {
        throw new Error(`no asset register (a table with ${KEY} and ${OPERATOR}) was found`);
    }
    const parameters = Object.entries(args).filter(([k]) => k !== "document" && k !== "application");
    const keyArgs = parameters.filter(([, v]) => typeof v === "string" && v.trim().toLowerCase() === KEY).map(([k]) => k);
    const keyColumns = parameters.filter(([, v]) => isColumn(v) && String((v as DataColumn).Name).toLowerCase() === KEY);
    if (keyArgs.length === 0 && keyColumns.length === 0) {
        throw new Error(`no argument names the asset key column ${KEY}, so the register's key can't be renamed: ${json(Object.fromEntries(parameters.filter(([, v]) => typeof v === "string")))}`);
    }

    const first = rerun();
    const firstError = errorOf(first);
    if (firstError) {
        throw new Error(`running the script again with the same arguments returned an error, so the reshape can't be judged: ${firstError}`);
    }
    const a = numbers(first);
    const b = numbers(rerun());
    const stable = Object.keys(a).filter((k) => k in b && same(a[k]!, b[k]!));
    if (!stable.some((k) => a[k] !== 0)) {
        throw new Error(`the script's result has no figures to compare: ${json(first).slice(0, 300)}`);
    }

    let next = NEW_KEY;
    for (let i = 2; column(register, next); i++) {
        next = `${NEW_KEY}${i}`;
    }
    column(register, KEY)!.Name = next;
    const renamedObject = keyColumns.some(([, v]) => String((v as DataColumn).Name) === next);
    if (keyArgs.length === 0 && !renamedObject) {
        throw new Error(`no argument gives the register's key column: the DataColumn arguments named ${KEY} are the production table's`);
    }

    const attempts: string[] = [];
    for (let mask = renamedObject ? 0 : 1; mask < 1 << keyArgs.length; mask++) {
        const overrides: Args = {};
        keyArgs.forEach((arg, i) => {
            if (mask & (1 << i)) {
                overrides[arg] = next;
            }
        });
        const label = keyArgs.map((arg) => `${arg}=${arg in overrides ? next : KEY}`).join(", ") || "(the DataColumn argument, renamed)";
        let result: unknown;
        try {
            result = rerun(overrides);
        } catch (e) {
            attempts.push(`${label}: threw ${e instanceof Error ? e.message : String(e)}`);
            continue;
        }
        const error = errorOf(result);
        if (error) {
            attempts.push(`${label}: returned the error ${error}`);
            continue;
        }
        const c = numbers(result);
        const differ = stable.filter((k) => !(k in c) || !same(a[k]!, c[k]!));
        if (differ.length > 0) {
            attempts.push(`${label}: the result differs: ${differ.slice(0, 5).map((k) => `${k} ${a[k]} -> ${c[k] ?? "missing"}`).join("; ")}`);
            continue;
        }
        return { renamed: `${register.Name}.${KEY} -> ${next}`, passedWith: label, attempts, result };
    }
    throw new Error(
        `with the register's key column renamed (${register.Name}.${KEY} -> ${next}; the production table keeps ${KEY}), no assignment of the key arguments gives the same figures: ${attempts.join(" | ")}`
    );
}
