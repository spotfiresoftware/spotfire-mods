import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

/** A column reference for an expression; a ] in the name is doubled. */
export function ref(name: string): string {
    return `[${name.replace(/]/g, "]]")}]`;
}

/** A text literal for an expression. */
export function quote(value: string): string {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export type ColumnKind = "text" | "number" | "period";

/**
 * The column for a role, or an error naming the role and the columns that could play it. A period is a date or a
 * number (a month number counted from the first month).
 */
export function resolveColumn(table: DataTable, name: string, role: string, kind: ColumnKind): { column: DataColumn } | { error: string } {
    const columns = Array.from(table.Columns);
    const fits = (c: DataColumn) =>
        kind === "text" ? true : kind === "number" ? c.DataType.IsNumeric : c.DataType.IsNumeric || c.DataType.Name === "Date" || c.DataType.Name === "DateTime";
    const found = columns.find((c) => c.Name === name) ?? columns.find((c) => c.Name.toLowerCase() === String(name ?? "").toLowerCase());
    if (found && fits(found)) {
        return { column: found };
    }
    const candidates = columns.filter(fits).map((c) => c.Name);
    return {
        error: `${table.Name} has no ${kind} column "${name ?? ""}" for the ${role}. Columns that could be the ${role}: ${candidates.join(", ") || "none"}. Ask the user which one.`
    };
}

/** A period as a sortable number (a date as yyyymmdd) and as a literal for an expression on its column. */
export interface Period {
    key: number;
    label: string;
    literal: string;
}

/** Reads each row's period; null for an empty value. */
export function periodReader(column: DataColumn): { cursor: DataValueCursor; read: () => Period | null } {
    if (column.DataType.IsNumeric) {
        const cursor = DataValueCursor.CreateNumeric(column);
        return {
            cursor,
            read: () => (cursor.IsCurrentValueValid ? { key: cursor.CurrentValue, label: String(cursor.CurrentValue), literal: String(cursor.CurrentValue) } : null)
        };
    }
    const cursor = DataValueCursor.CreateTime(column);
    const fn = column.DataType.Name === "DateTime" ? "DateTime" : "Date";
    return {
        cursor,
        read: () => {
            if (!cursor.IsCurrentValueValid) {
                return null;
            }
            const d = cursor.CurrentValue;
            const pad = (n: number) => String(n).padStart(2, "0");
            return {
                key: d.Year * 10000 + d.Month * 100 + d.Day,
                label: `${d.Year}-${pad(d.Month)}-${pad(d.Day)}`,
                literal: `${fn}(${d.Year}, ${d.Month}, ${d.Day})`
            };
        }
    };
}

/** Every row of a table. */
export function allRows(table: DataTable): IndexSet {
    return new IndexSet(table.RowCount, true);
}

/** The latest `count` distinct periods of the column, oldest first. */
export function latestPeriods(table: DataTable, column: DataColumn, count: number): Period[] {
    const { cursor, read } = periodReader(column);
    const seen = new Map<number, Period>();
    for (const _ of table.GetRows(allRows(table), cursor)) {
        const p = read();
        if (p && !seen.has(p.key)) {
            seen.set(p.key, p);
        }
    }
    return [...seen.values()].sort((a, b) => a.key - b.key).slice(-count);
}

/** Each entity's text value of a second column, from a table with one row per entity (e.g. the asset register). */
export function valueByEntity(table: DataTable, entity: DataColumn, value: DataColumn): Map<string, string> {
    const id = DataValueCursor.CreateFormatted(entity);
    const v = DataValueCursor.CreateFormatted(value);
    const out = new Map<string, string>();
    for (const _ of table.GetRows(allRows(table), id, v)) {
        if (id.IsCurrentValueValid) {
            out.set(id.CurrentValue, v.IsCurrentValueValid ? v.CurrentValue : "");
        }
    }
    return out;
}

export const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;
