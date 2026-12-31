import { Visualization } from "spotfire/dxp/application/visuals";
import { DataFlowBuilder, DataRowReaderColumn, DataSourcePromptMode } from "spotfire/dxp/data";
import { DataTableDataSource } from "spotfire/dxp/data/import";
import { AddCalculatedColumnTransformation } from "spotfire/dxp/data/transformations";

// A visual insight agent that runs a data flow during the insight phase to compute a derived
// column in the background, without modifying the document. Data flows are data sources, so they
// can be executed on the background thread; the same flow could be added as a data table in the
// action phase to reuse the calculation.
export function dataflowInsightAgent({ context }: VisualContext) {
    const visualization = context.Visual.As(Visualization);
    const table = visualization?.Data.DataTableReference;
    if (table == null || table.RowCount == 0) {
        context.ReportResult("No data available", "This agent needs a visualization backed by a non-empty data table.");
        return;
    }

    context.UserInteraction.ReportProgress("Computing values with a data flow...");

    // Build a data flow starting from the visual's data table and add a calculated column.
    // Replace the expression with one that references columns in your own table.
    const dataSource = new DataTableDataSource(table);
    const dataFlowBuilder = new DataFlowBuilder(dataSource, context.ImportContext);
    dataFlowBuilder.AddTransformation(new AddCalculatedColumnTransformation("Adjusted", "[Sales] * 1.1"));

    const dataFlow = dataFlowBuilder.Build();
    const connection = dataFlow.Connect(context.ImportContext, DataSourcePromptMode.None);
    const reader = connection.ExecuteQuery2();
    try {
        // Map the reader columns by name for easy access.
        const columns: { [name: string]: DataRowReaderColumn } = {};
        for (const column of reader.Columns) {
            columns[column.Name] = column;
        }

        // Read the computed column and aggregate the valid values.
        const adjusted = columns["Adjusted"];
        let total = 0;
        let rowCount = 0;
        while (reader.MoveNext()) {
            const value = adjusted.Cursor.CurrentDataValue;
            if (value.HasValidValue) {
                total += value.ValidValue as number;
                rowCount++;
            }
        }

        context.ReportResult(
            "Data flow complete",
            `Computed the 'Adjusted' column over ${rowCount} rows; the total is ${total}.`
        );
    } finally {
        reader.Dispose();
        connection.Dispose();
    }
}

RegisterEntryPoint(dataflowInsightAgent);
