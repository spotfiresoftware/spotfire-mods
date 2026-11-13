import { ScatterPlot } from "spotfire/dxp/application/visuals";
import {
    DataFunctionDefinition,
    OutputParameter,
    ParameterType,
    TableOutputBuilder
} from "spotfire/dxp/data/datafunctions";
import { LibraryManager } from "spotfire/dxp/framework/library";

export function dataFunctionWithDataViewDefinition({
    document,
    application,
    integerColumns
}: DataFunctionWithDataViewDefinitionParameters) {
    // Assume there is a data function in the library which takes a table of integer columns.
    const dataFunctionName = "my-data-function";
    const libraryManager = application.GetService(LibraryManager)!;
    const items = Array.from(libraryManager.Search(`datafunction:${dataFunctionName}`));
    if (items.length === 0) {
        throw new Error(`Failed to find a data function with the name '${dataFunctionName}' in the library.`);
    }

    // Load the definition and extract the input and output parameters.
    const definition = DataFunctionDefinition.Load(items[0], libraryManager);

    // We expect to find an input with a specific name.
    const inputs = nameMap(definition.InputParameters);
    const columnInputName = "integerColumns";
    if (!(columnInputName in inputs)) {
        throw new Error(`Expected data function to have parameter with the name '${columnInputName}'.`);
    }

    // Add the data function to the document and configure its input.
    const dataFunction = document.Data.DataFunctions.AddNew("df-from-snippet", definition);
    dataFunction.Inputs.SetInput(inputs[columnInputName], integerColumns);

    // Configure the output to be a new table.
    const outputTableName = "table-from-snippet";
    const builder = new TableOutputBuilder(outputTableName);
    const tableOutput = getSingleTableOutput(definition.OutputParameters);
    dataFunction.Outputs.SetTableOutput(tableOutput, builder);

    // Wait for the data function to execute.
    dataFunction.ExecuteSynchronously();

    // Show the output in a scatter plot.
    const scatterPlot = document.ActivePageReference!.Visuals.AddNew(ScatterPlot);
    scatterPlot.Data.DataTableReference = document.Data.Tables.Item.get(outputTableName);
    scatterPlot.AutoConfigure();
}

/**
 * Gets a single table output parameter from the outputs, throwing an error
 * if there isn't exactly one such parameter.
 * @param outputs The output parameter of a data function.
 * @returns The output parameter which is a table.
 */
function getSingleTableOutput(outputs: Iterable<OutputParameter>) {
    const params = Array.from(outputs);
    if (params.length !== 1) {
        throw new Error("Expected data function to have a single output parameter.");
    }

    const tableOutput = params[0];
    if (tableOutput.ParameterType !== ParameterType.Table) {
        throw new Error("Expected output parameter to be a table.");
    }

    return tableOutput;
}

/**
 * Creates a map from an item's "Name" to itself.
 * @param items Items which have a "Name" property.
 * @returns A map from "Name" to the item.
 */
function nameMap<T extends { Name: string }>(items: Iterable<T>) {
    const map: { [name: string]: T } = {};
    for (const item of items) {
        map[item.Name] = item;
    }
    return map;
}

RegisterEntryPoint(dataFunctionWithDataViewDefinition);
