import { DataValueCursor } from "spotfire/dxp/data";

// Typed cursor: CreateFormatted has CurrentValue. The generic DataValueCursor.Create(column) has no CurrentValue;
// it has CurrentDataValue.ValidValue. Dates: CreateTime, a System.DateTime with .Year and .Month.
// See node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/dataflow/reading-data-values.md.

const MAX_ROWS = 50;

/**
 * A read-only script: returns the rows marked in a data table, with formatted values, so the
 * AI can talk about the rows the user selected. Returns at most MAX_ROWS rows.
 */
function getMarkedRows({ document, dataTable }: GetMarkedRowsParameters) {
    // Active...Reference members are null when there is nothing active.
    const marking = document.ActiveMarkingSelectionReference;
    if (!marking) {
        return { error: "The analysis has no active marking." };
    }

    const markedRows = marking.GetSelection(dataTable).AsIndexSet();
    if (markedRows.Count === 0) {
        return { error: `No rows are marked in '${dataTable.Name}'. Ask the user to mark some rows.` };
    }

    // .NET collections are iterable but not indexable: Array.from makes a JavaScript array.
    const columns = Array.from(dataTable.Columns);
    const cursors = columns.map((column) => DataValueCursor.CreateFormatted(column));
    const rows: Record<string, string>[] = [];
    for (const _row of dataTable.GetRows(markedRows, ...cursors)) {
        if (rows.length === MAX_ROWS) {
            break;
        }
        const row: Record<string, string> = {};
        columns.forEach((column, i) => (row[column.Name] = cursors[i].CurrentValue));
        rows.push(row);
    }

    return { markedRowCount: markedRows.Count, rows };
}

RegisterEntryPoint<
    GetMarkedRowsParameters,
    { markedRowCount: number; rows: Record<string, string>[] }
>(getMarkedRows);
