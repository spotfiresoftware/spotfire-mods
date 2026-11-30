import { BarChart } from "spotfire/dxp/application/visuals";

// Gives a bar chart's most recently added reference layer its own color scale, instead of
// inheriting the parent chart's color axis. New in 2.5 via ReferenceLayerColorAxis.InheritScale.
export function referenceLayerColorScale({ visual }: ReferenceLayerColorScaleParameters) {
    const chart = visual.As(BarChart);
    if (chart == null) {
        throw new Error("The visualization is not a bar chart.");
    }

    const layer = chart.Layers.AddNewReferenceLayer();
    layer.Expression = "Avg([Sales])";

    const colorAxis = layer.ColorAxis;
    colorAxis.InheritScale = false;
    colorAxis.Expression = "[Category]";
}

RegisterEntryPoint(referenceLayerColorScale);
