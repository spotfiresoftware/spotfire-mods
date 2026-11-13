import { Visualization } from "spotfire/dxp/application/visuals";
import { DataSourcePromptMode } from "spotfire/dxp/data";
import {
    DataFunctionDefinition,
    DataFunctionExecutorService,
    DataFunctionInvocationBuilder
} from "spotfire/dxp/data/datafunctions";
import { DataTableDataSource } from "spotfire/dxp/data/import";
import { LibraryManager } from "spotfire/dxp/framework/library";

// A visual insight agent that runs a registered data function during the insight phase.
// New in 2.5, DataFunctionExecutorService lifts the single-input/single-output restriction of
// DataFunctionTransformation: feed it any number of named inputs (data readers and scalar values)
// and read back the named outputs as DataRowReaders, all on the background thread.
export function dataFunctionInsightAgent({ context }: VisualContext) {
    const visualization = context.Visual.As(Visualization);
    const table = visualization?.Data.DataTableReference;
    if (table == null) {
        context.ReportResult("No data available", "This agent needs a visualization backed by a data table.");
        return;
    }

    // Find the data function definition in the library (requires the LibraryRead capability).
    const libraryManager = context.ImportContext.GetService(LibraryManager)!;
    const items = Array.from(libraryManager.Search("datafunction:my-data-function"));
    if (items.length == 0) {
        context.ReportResult("Data function not found", "Could not find the data function 'my-data-function' in the library.");
        return;
    }

    context.UserInteraction.ReportProgress("Running the data function...");
    const definition = DataFunctionDefinition.Load(items[0], libraryManager);

    // Feed the visual's data table into the function as the 'in_table' input.
    const tableConnection = new DataTableDataSource(table).Connect(context.ImportContext, DataSourcePromptMode.None);
    const tableReader = tableConnection.ExecuteQuery2();
    try {
        const invocationBuilder = new DataFunctionInvocationBuilder(definition, context.ImportContext);
        invocationBuilder.AddInput("in_table", tableReader);
        const invocation = invocationBuilder.Build();

        const executor = context.ImportContext.GetService(DataFunctionExecutorService)!;
        executor.Execute(invocation);

        // Read a named output of the data function. The output reader's lifetime is owned by the
        // invocation, so it does not need to be disposed here.
        const output = invocation.GetOutput("out_table");
        let rowCount = 0;
        while (output.MoveNext()) {
            rowCount++;
        }

        context.ReportResult("Data function complete", `The data function produced ${rowCount} output rows.`);
    } finally {
        tableReader.Dispose();
        tableConnection.Dispose();
    }
}

RegisterEntryPoint(dataFunctionInsightAgent);
