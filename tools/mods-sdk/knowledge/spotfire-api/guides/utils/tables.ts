/**
 * @spec-id utilities.tables
 *
 * DataTable and DataColumn lookup helpers. Wrap the noisy
 * `OutParam.create(...)` + `TryGetValue(...)` pattern so call sites read as a
 * single expression and never forget the null-check.
 *
 * Use the `tryGet*` variants when the absence of the table/column is a
 * recoverable condition; use the throwing variants when missing data should
 * abort the script with a useful error.
 */

/**
 * Look up a DataTable by name. Throws with the list of available table names
 * when not found.
 */
export function getTableByName(
    document: Spotfire.Dxp.Application.Document,
    tableName: string
): Spotfire.Dxp.Data.DataTable {
    const out = OutParam.create(Spotfire.Dxp.Data.DataTable);
    if (!document.Data.Tables.TryGetValue(tableName, out.out)) {
        const available = Array.from(document.Data.Tables)
            .map((t: any) => t.Name as string)
            .join(", ");
        throw new Error(`DataTable '${tableName}' not found. Available: [${available}]`);
    }
    return out.value!;
}

/**
 * Look up a DataTable by name without throwing. Returns null when absent.
 */
export function tryGetTableByName(
    document: Spotfire.Dxp.Application.Document,
    tableName: string
): Spotfire.Dxp.Data.DataTable | null {
    const out = OutParam.create(Spotfire.Dxp.Data.DataTable);
    if (!document.Data.Tables.TryGetValue(tableName, out.out)) {
        return null;
    }
    return out.value!;
}

/**
 * Look up a DataColumn by name on the given table. Throws with the list of
 * available column names when not found.
 */
export function getColumnByName(
    table: Spotfire.Dxp.Data.DataTable,
    columnName: string
): Spotfire.Dxp.Data.DataColumn {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (!table.Columns.TryGetValue(columnName, out.out)) {
        const available = Array.from(table.Columns)
            .map((c: any) => c.Name as string)
            .join(", ");
        throw new Error(
            `Column '${columnName}' not found on '${table.Name}'. Available: [${available}]`
        );
    }
    return out.value!;
}

/**
 * Look up a DataColumn by name on the given table without throwing.
 * Returns null when absent.
 */
export function tryGetColumnByName(
    table: Spotfire.Dxp.Data.DataTable,
    columnName: string
): Spotfire.Dxp.Data.DataColumn | null {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (!table.Columns.TryGetValue(columnName, out.out)) {
        return null;
    }
    return out.value!;
}
