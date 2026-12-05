import { DataColumn, DataValueCursor } from "spotfire/dxp/data";

/** How a production table gives the month: a date, or a month number counted from the start of the data. */
export type MonthKind = "date" | "number";

export interface MonthReader {
    kind: MonthKind;
    cursor: DataValueCursor;
    /** The current row's month as a sortable number (year × 12 + month for a date, the number itself), or null. */
    key(): number | null;
    /** A label for a month key: "2025-12" for a date, "month 60" for a month number. */
    label(key: number): string;
}

/** Reads the month role in either shape; null when the column is neither a date nor a number. */
export function monthReader(column: DataColumn): MonthReader | null {
    if (column.DataType.IsTime) {
        const cursor = DataValueCursor.CreateTime(column);
        return {
            kind: "date",
            cursor,
            key: () => (cursor.IsCurrentValueValid ? cursor.CurrentValue.Year * 12 + cursor.CurrentValue.Month - 1 : null),
            label: (key) => `${Math.floor(key / 12)}-${String((key % 12) + 1).padStart(2, "0")}`
        };
    }
    if (column.DataType.IsNumeric) {
        const cursor = DataValueCursor.CreateNumeric(column);
        return {
            kind: "number",
            cursor,
            key: () => (cursor.IsCurrentValueValid ? Math.round(cursor.CurrentValue) : null),
            label: (key) => `month ${key}`
        };
    }
    return null;
}
