import { CrossTablePlot } from "spotfire/dxp/application/visuals";

export function switchCrossTableAxis({ visual }: SwitchCrossTableAxisParameters) {
    const crossTable = visual.As(CrossTablePlot);

    // Throw an informative error if the user hasn't provided a visualization which is a cross table.
    if (crossTable == null) {
        throw new Error(
            `The visual provided is not a cross table, visualization type is: ${visual.TypeId.DisplayName}.`
        );
    }

    // Store the current expressions in local variables.
    const columnAxisExpression = crossTable.ColumnAxis.Expression;
    const rowAxisExpression = crossTable.RowAxis.Expression;

    // Swap them.
    crossTable.ColumnAxis.Expression = rowAxisExpression;
    crossTable.RowAxis.Expression = columnAxisExpression;
}

RegisterEntryPoint(switchCrossTableAxis);
