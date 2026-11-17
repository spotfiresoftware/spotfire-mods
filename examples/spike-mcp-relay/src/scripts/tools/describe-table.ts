/** What the script returns to the AI that runs it. */
interface DescribeTableResult {
    rowCount: number;
    columns: { name: string; dataType: string; expression?: string }[];
}

/**
 * A read-only script: it runs on a snapshot of the analysis, so it can read the
 * document but not change it, and its result is passed to the AI.
 */
function describeTable({ dataTable }: DescribeTableParameters) {
    return {
        rowCount: dataTable.RowCount,
        columns: Array.from(dataTable.Columns, (column) => ({
            name: column.Name,
            dataType: column.DataType.Name,
            expression: column.Properties.CalculatedExpression || undefined,
        })),
    };
}

// The type arguments check that the script returns a DescribeTableResult, or
// { error: string } to tell the AI what to do differently.
RegisterEntryPoint<DescribeTableParameters, DescribeTableResult>(describeTable);
