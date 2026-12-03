import { DataColumn, DataTable } from "spotfire/dxp/data";

export type ColumnKind = "any" | "number" | "date";

function fits(column: DataColumn, kind: ColumnKind): boolean {
    const type = column.DataType;
    return kind === "any" || (kind === "number" ? type.IsNumeric : type.IsTime);
}

/** The column for a role, or an error naming the role and the columns of the table that could play it. */
export function resolveColumn(table: DataTable, name: string, role: string, kind: ColumnKind = "any"): { column: DataColumn } | { error: string } {
    const columns = Array.from(table.Columns);
    const wanted = (name ?? "").trim();
    const found = columns.find((c) => c.Name === wanted) ?? columns.find((c) => c.Name.toLowerCase() === wanted.toLowerCase());
    if (found && fits(found, kind)) {
        return { column: found };
    }
    const candidates = columns.filter((c) => fits(c, kind)).map((c) => c.Name);
    const what = kind === "any" ? "" : kind === "number" ? " numeric" : " date";
    return {
        error: `No${what} ${role} column "${wanted}" in ${table.Name}. Columns that could be the ${role}: ${candidates.join(", ") || "none"}. Ask the user which one.`
    };
}
