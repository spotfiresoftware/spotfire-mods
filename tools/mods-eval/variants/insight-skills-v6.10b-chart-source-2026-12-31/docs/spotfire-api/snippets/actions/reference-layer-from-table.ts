import { BarChart } from "spotfire/dxp/application/visuals";

// Adds a reference layer to a bar chart and drives it from a separate data table and filter,
// independent of the chart's own data. New in 2.5 via ReferenceLayer.Data.
export function referenceLayerFromTable({ visual, referenceTable }: ReferenceLayerFromTableParameters) {
    const chart = visual.As(BarChart);
    if (chart == null) {
        throw new Error("The visualization is not a bar chart.");
    }

    const layer = chart.Layers.AddNewReferenceLayer();
    layer.Data.DataTableReference = referenceTable;
    layer.Data.WhereClauseExpression = "[Region] = 'West'";
    layer.Expression = "Avg([Sales])";
}

RegisterEntryPoint(referenceLayerFromTable);
