import { DataColumn, DataValueCursor } from "spotfire/dxp/data";

/** How a production table gives the month: a date. */
export type MonthKind = "date";

export interface MonthReader {
    kind: MonthKind;
    cursor: DataValueCursor;
    /** The current row's month as a sortable number (year × 12 + month), or null. */
    key(): number | null;
    /** A label for a month key: "2025-12". */
    label(key: number): string;
}

/** Reads the month role; null when the column is not a date. */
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
    return null;
}
