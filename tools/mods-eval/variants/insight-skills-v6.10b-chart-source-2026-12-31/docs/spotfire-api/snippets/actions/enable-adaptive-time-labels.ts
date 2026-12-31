import { LineChart } from "spotfire/dxp/application/visuals";
import { AdaptiveTimeLabels } from "spotfire/dxp/application/visuals/components/continuousdatetime";

// Configures adaptive date/time labels on a line chart's category (X) axis. Adaptive labels
// automatically tailor the date/time formatting to the visible range of the scale.
export function enableAdaptiveTimeLabels({ lineChart }: EnableAdaptiveTimeLabelsParameters) {
    const chart = lineChart.As(LineChart);
    if (chart == null) {
        throw new Error("The visualization is not a line chart.");
    }

    const labels = chart.XAxis.Scale.AdaptiveTimeLabels;
    labels.Enabled = true;
    labels.MultipleLines = true;
    labels.DateFormat = AdaptiveTimeLabels.Format.AbbreviatedMonthName;
}

RegisterEntryPoint(enableAdaptiveTimeLabels);
