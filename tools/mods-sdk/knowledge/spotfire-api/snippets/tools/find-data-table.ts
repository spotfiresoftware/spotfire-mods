import { DataTable } from "spotfire/dxp/data";

/**
 * A read-only script: looks up a data table by name. Shows OutParam, which stands in for a C#
 * `out` parameter in Try... methods. Prefer a DataTable parameter when the AI can pass the table
 * itself; use a name when it comes from text, e.g. a skill's reference file.
 */
function findDataTable({ document, tableName }: FindDataTableParameters) {
    const table = OutParam.create(DataTable);
    if (!document.Data.Tables.TryGetValue(tableName, table.out)) {
        return {
            error: `There is no data table named '${tableName}'.`,
            availableTables: Array.from(document.Data.Tables, (t) => t.Name),
        };
    }

    const found = table.value;
    return { name: found.Name, rowCount: found.RowCount, columnCount: found.Columns.Count };
}

RegisterEntryPoint<
    FindDataTableParameters,
    { name: string; rowCount: number; columnCount: number }
>(findDataTable);
