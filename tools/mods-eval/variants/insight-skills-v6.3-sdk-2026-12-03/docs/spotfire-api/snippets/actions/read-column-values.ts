import { DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

// Typed cursor: CreateFormatted has CurrentValue. The generic DataValueCursor.Create(column) has no CurrentValue;
// it has CurrentDataValue.ValidValue. Dates: CreateTime, a System.DateTime with .Year and .Month.
// See node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/dataflow/reading-data-values.md.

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
