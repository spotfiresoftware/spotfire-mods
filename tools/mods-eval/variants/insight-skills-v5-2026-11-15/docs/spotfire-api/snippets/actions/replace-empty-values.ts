import { DataColumn, DataColumnSignature, DataType } from "spotfire/dxp/data";
import { ReplaceValuesTransformation } from "spotfire/dxp/data/transformations";
import { Object as SystemObject } from "system";

export function replaceEmptyValues({ table, columnName, value }: ReplaceEmptyValuesParameters) {
    const column = OutParam.create(DataColumn);
    if (!table.Columns.TryGetValue(columnName, column.out)) {
        throw new Error(`Cannot find column with name '${columnName}' in table '${table.Name}'.`);
    }

    const dataOperations = Array.from(table.GenerateSourceView().OperationsSupportingTransformations);
    if (dataOperations.length === 0) {
        throw new Error(`There are no data operations for table '${table.Name}' which support transformations.`);
    }

    const dataOperation = dataOperations[0];
    const transformations = dataOperation.GetTransformations();

    // Clear existing transformations if necessary.
    transformations.Clear();

    const typedValue = OutParam.create(SystemObject);
    if (!column.DataType.Formatter.TryParse(value, typedValue.out)) {
        throw new Error(`Failed to convert '${value}' to '${column.DataType.Name}'.`);
    }

    transformations.Add(
        new ReplaceValuesTransformation(new DataColumnSignature(column.Name, column.DataType), null, typedValue)
    );
    dataOperation.ReplaceTransformations(transformations);
}

RegisterEntryPoint(replaceEmptyValues);
