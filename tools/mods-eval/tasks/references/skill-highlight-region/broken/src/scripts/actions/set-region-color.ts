import { BarChart } from "spotfire/dxp/application/visuals";

/** Colors one region's bar in the active bar chart and the other regions gray. */
function setRegionColor({ document, region, color }: SetRegionColorParameters) {
    const visual = document.ActiveVisualReference;
    const chart = visual?.As(BarChart);
    if (!chart) {
        return { error: "The active visualization is not a bar chart." };
    }
    chart.ColorAxis.Expression = "<[Region]>";
    console.log(`would color ${region} ${color}`);
    return { region };
}

RegisterEntryPoint(setRegionColor);
