import { DataTable } from "spotfire/dxp/data";

export function addCalculatedColumn({ column }: AddCalculatedColumnParameters) {
    const dataTable = column.Context.GetAncestor(DataTable)!;
    const calculatedColumnName = `${column.Name}-Calculated`;
    dataTable.Columns.AddCalculatedColumn(calculatedColumnName, `${column.NameEscapedForExpression} * 2`);
}

RegisterEntryPoint(addCalculatedColumn);
