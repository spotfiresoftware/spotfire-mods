import { DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

export function readColumnValues({ column }: ReadColumnValuesParameters) {
    const table = column.Context.GetAncestor(DataTable)!;
    const rowsToInclude = new IndexSet(table.RowCount, true);
    const cursor = DataValueCursor.CreateFormatted(column);
    for (const row of table.GetRows(rowsToInclude, cursor)) {
        const rowIndex = row.Index;
        const value = cursor.CurrentValue;

        if (rowIndex < 10) {
            console.log(`Row ${rowIndex} = ${value}`);
        } else if (rowIndex === 10) {
            // Logging all data would be very performance intensive for large data tables.
            console.log("Skipping logging of further rows.");
        }
    }
}

RegisterEntryPoint(readColumnValues);
