// mods-eval grader for "the delivered script names no table or column of the user's data, so it can be reused with new
// data": inside the replay's transaction (rolled back afterwards), it renames the user's data that the agent's script
// receives through its parameters, and runs the script again with the new names.
// - A column parameter is a string argument that refers to a column of a data table the script gets (a DataTable
//   argument, or a table the script takes by name: a string argument naming a table of the analysis): its whole value
//   is the column's name ("volume_boe"), or it holds the column as a bracketed reference in an expression
//   ("Sum([volume_boe])", "[asset_id] = 'A-001'"). Each such column is renamed to <name>_renamed (in every one of those
//   tables that has it), and a table taken by name to <name>_renamed. A DataColumn argument (a manifest parameter of
//   type DataColumn) is a column parameter too: that column is renamed, and the script gets the same column again.
// - The script runs once more with the old names first, twice in all, to see which figures of its result are stable;
//   then with the new names: the column and table arguments get the new names, and "[old]" references in its other
//   string arguments (expressions) become "[new]".
// It fails when no argument refers to a column in any of those forms (the script names the user's columns itself),
// when the run with
// the new names throws or returns { error }, when its result still names a renamed column in brackets ("[old]"), or
// when a number of the result that was the same in both runs with the old names (a row count, an asset count) differs.
// Returns what it renamed, the arguments of the last run, and the results.
import { DataColumn, DataTable } from "spotfire/dxp/data";

type Args = Record<string, unknown>;
const SUFFIX = "_renamed";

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

/** A DataTable argument: an object with columns whose name is a table of the analysis. */
function isTable(value: unknown, document: Spotfire.Dxp.Application.Document): value is DataTable {
    if (!value || typeof value !== "object") {
        return false;
    }
    try {
        const t = value as DataTable;
        if (t.Columns == null || t.Name == null) {
            return false;
        }
        const name = String(t.Name);
        return Array.from(document.Data.Tables).some((d) => String(d.Name) === name);
    } catch {
        return false;
    }
}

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

/** The numbers of a result by path, e.g. { "count": 14, "rows.0.n": 3 }. */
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

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const parameters = Object.entries(args).filter(([k]) => k !== "document" && k !== "application");
    const passed = parameters.filter(([, v]) => isTable(v, document)).map(([, v]) => v as DataTable);
    const strings = parameters.filter(([, v]) => typeof v === "string") as [string, string][];
    const columnObjects = parameters
        .filter(([, v]) => !isTable(v, document) && isColumn(v))
        .map(([arg, v]) => ({ arg, column: v as DataColumn, name: String((v as DataColumn).Name) }));

    // Tables taken by name.
    const byName: { arg: string; table: DataTable }[] = [];
    for (const [arg, value] of strings) {
        const table = Array.from(document.Data.Tables).find((t) => String(t.Name).toLowerCase() === value.trim().toLowerCase());
        if (table && !passed.some((p) => String(p.Name) === String(table.Name))) {
            byName.push({ arg, table });
        }
    }
    const tables = [...passed, ...byName.map((b) => b.table)];
    if (tables.length === 0 && columnObjects.length === 0) {
        throw new Error("the script takes no data table, by reference or by name: it names the user's table itself");
    }

    // Column parameters: string arguments naming a column of one of those tables, as the whole value or as a bracketed
    // reference in an expression ("Sum([volume_boe])", "[asset_id] = 'A-001'").
    const columnArgs: { arg: string; name: string; columns: DataColumn[] }[] = [];
    const resolve = (name: string) => (name ? tables.map((t) => column(t, name)).filter((c): c is DataColumn => c !== null) : []);
    for (const [arg, value] of strings) {
        if (byName.some((b) => b.arg === arg)) {
            continue;
        }
        const name = value.trim();
        const whole = resolve(name);
        if (whole.length > 0) {
            columnArgs.push({ arg, name, columns: whole });
            continue;
        }
        for (const m of value.matchAll(/\[((?:[^\]]|\]\])+)\]/g)) {
            const ref = m[1]!.replace(/\]\]/g, "]").trim();
            const columns = resolve(ref);
            if (columns.length > 0 && !columnArgs.some((c) => c.arg === arg && c.name.toLowerCase() === ref.toLowerCase())) {
                columnArgs.push({ arg, name: ref, columns });
            }
        }
    }
    if (columnArgs.length === 0 && columnObjects.length === 0) {
        throw new Error(
            `the script takes no column parameters: it names the user's columns itself (no DataColumn argument, and no string argument names a column, whole or as [column]; its string arguments: ${strings.map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(", ") || "none"})`
        );
    }

    const first = rerun();
    const firstError = errorOf(first);
    if (firstError) {
        throw new Error(`running the script again with the same arguments returned an error, so renaming can't be judged: ${firstError}`);
    }
    const second = rerun();
    const a = numbers(first);
    const b = numbers(second);
    const stable = Object.keys(a).filter((k) => b[k] === a[k]);

    // Rename the columns, then the tables taken by name.
    const renamed: Record<string, string> = {};
    for (const c of columnArgs) {
        const key = c.name.toLowerCase();
        if (renamed[key]) {
            continue;
        }
        let next = `${c.name}${SUFFIX}`;
        for (let i = 2; tables.some((t) => column(t, next)); i++) {
            next = `${c.name}${SUFFIX}${i}`;
        }
        for (const t of tables) {
            const col = column(t, c.name);
            if (col) {
                col.Name = next;
            }
        }
        renamed[key] = next;
    }
    // DataColumn arguments: the script gets the same column objects again, under their new names.
    const anyTableHas = (name: string) => Array.from(document.Data.Tables).some((t) => column(t, name) !== null);
    for (const c of columnObjects) {
        const key = c.name.toLowerCase();
        if (String(c.column.Name) !== c.name) {
            continue;
        }
        let next = renamed[key];
        if (!next) {
            next = `${c.name}${SUFFIX}`;
            for (let i = 2; anyTableHas(next); i++) {
                next = `${c.name}${SUFFIX}${i}`;
            }
            renamed[key] = next;
        }
        c.column.Name = next;
    }
    const renamedTables: Record<string, string> = {};
    for (const { table } of byName) {
        const old = String(table.Name);
        if (renamedTables[old.toLowerCase()]) {
            continue;
        }
        let next = `${old}${SUFFIX}`;
        for (let i = 2; Array.from(document.Data.Tables).some((t) => String(t.Name).toLowerCase() === next.toLowerCase()); i++) {
            next = `${old}${SUFFIX}${i}`;
        }
        table.Name = next;
        renamedTables[old.toLowerCase()] = next;
    }

    const overrides: Args = {};
    for (const [arg, value] of strings) {
        const key = value.trim().toLowerCase();
        if (renamedTables[key] && byName.some((b) => b.arg === arg)) {
            overrides[arg] = renamedTables[key];
        } else if (renamed[key] && columnArgs.some((c) => c.arg === arg)) {
            overrides[arg] = renamed[key];
        } else {
            let text = value;
            for (const [old, next] of [...Object.entries(renamed), ...Object.entries(renamedTables)]) {
                text = text.replace(new RegExp(`\\[\\s*${escapeRe(old)}\\s*\\]`, "gi"), `[${next}]`);
            }
            if (text !== value) {
                overrides[arg] = text;
            }
        }
    }
    const what = [
        ...Object.entries(renamed).map(([o, n]) => `column ${o} -> ${n}`),
        ...Object.entries(renamedTables).map(([o, n]) => `table ${o} -> ${n}`)
    ].join(", ");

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
    const text = json(result);
    const stale = Object.keys(renamed).filter((old) => new RegExp(`\\[\\s*${escapeRe(old)}\\s*\\]`, "i").test(text));
    if (stale.length > 0) {
        throw new Error(`with ${what}, the script's result still names ${stale.map((s) => `[${s}]`).join(", ")}: ${text.slice(0, 300)}`);
    }
    const c = numbers(result);
    const differ = stable.filter((k) => k in c && c[k] !== a[k]);
    if (differ.length > 0) {
        throw new Error(`with ${what}, the result differs: ${differ.map((k) => `${k} ${a[k]} -> ${c[k]}`).join("; ")}`);
    }
    return { renamed: what, overrides, first, renamedRun: result };
}
