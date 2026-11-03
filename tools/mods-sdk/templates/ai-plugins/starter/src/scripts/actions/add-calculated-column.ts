/** What the script returns to the AI that runs it. */
interface AddCalculatedColumnResult {
    columnName: string;
}

/**
 * A script that changes the document. The AI runs it when the user asks for a
 * new column, and the user can undo it.
 */
function addCalculatedColumn({
    dataTable,
    columnName,
    expression,
}: AddCalculatedColumnParameters) {
    const column = dataTable.Columns.AddCalculatedColumn(columnName, expression);
    if (!column.IsValid) {
        dataTable.Columns.Remove(column);
        return {
            error: `The expression '${expression}' is not valid. Check the column names with the Describe table script and try again.`,
        };
    }

    // The column may have been renamed to keep column names unique.
    return { columnName: column.Name };
}

RegisterEntryPoint<AddCalculatedColumnParameters, AddCalculatedColumnResult>(
    addCalculatedColumn
);
