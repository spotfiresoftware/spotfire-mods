import { HierarchyDefinition, HierarchyNestingMode } from "spotfire/dxp/data";
import { String as SystemString } from "system";

export function addHierarchyColumn({ table, columnNames, hierarchyColumnName }: AddHierarchyColumnParameters) {
    // Split the input string to get the names of the columns.
    const columns = columnNames.split(",");

    // Create column expressions from the names, e.g. [column1].
    const columnExpressions = columns.map(columnName => `[${columnName}]`);

    // Create a managed array required by the HierarchyDefinition constructor.
    const expressions = TypedArray.create(SystemString, columnExpressions);

    // Create the definition from the hierarchy column.
    const definition = new HierarchyDefinition(HierarchyNestingMode.Nested, expressions);

    try {
        // Add the column to the table.
        console.log(
            `Creating a hierarchy column called '${hierarchyColumnName}' with the expressions '${columnExpressions}'.`
        );
        table.Columns.AddHierarchyColumn(hierarchyColumnName, definition);
    } catch (e) {
        console.log(`Creating column failed: ${e}`);
    }
}

RegisterEntryPoint(addHierarchyColumn);
