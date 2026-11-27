import { AddColumnsSettings, DataColumn, DataColumnSignature, DataTable, JoinType } from "spotfire/dxp/data";
import { DataTableDataSource } from "spotfire/dxp/data/import";
import { Dictionary, List } from "system/collections/generic";

export function insertColumnsWithColumnMatch({
    srcTable,
    srcColumn,
    destTable,
    destColumn,
    ignoreColumns
}: InsertColumnsWithColumnMatchParameters) {
    const destCol = getColumnOrThrow(destTable, destColumn);
    const srcCol = getColumnOrThrow(srcTable, srcColumn);

    // The matching column.
    const map = new Dictionary(DataColumnSignature, DataColumnSignature);
    map.Add(new DataColumnSignature(destCol), new DataColumnSignature(srcCol));

    // Columns to ignore.
    const ignoredColumns = new List(DataColumnSignature);
    for (const ignoreColumn of ignoreColumns.split(",")) {
        ignoredColumns.Add(new DataColumnSignature(getColumnOrThrow(srcTable, ignoreColumn)));
    }

    const settings = new AddColumnsSettings(map, JoinType.InnerJoin, ignoredColumns);
    const dataSource = new DataTableDataSource(srcTable);
    destTable.AddColumns(dataSource, settings);
}

function getColumnOrThrow(table: DataTable, columnName: string) {
    const col = OutParam.create(DataColumn);
    if (!table.Columns.TryGetValue(columnName, col.out)) {
        throw new Error(`Cannot find column '${columnName}' in table '${table.Name}'.`);
    }
    return col.value;
}

RegisterEntryPoint(insertColumnsWithColumnMatch);
