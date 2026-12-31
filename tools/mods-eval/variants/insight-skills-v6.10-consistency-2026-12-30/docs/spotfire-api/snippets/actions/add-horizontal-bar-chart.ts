import { BarChart, BarChartOrientation } from "spotfire/dxp/application/visuals";

export function addHorizontalBarChart({ document }: AddHorizontalBarChartParameters) {
    const page = document.ActivePageReference ?? document.Pages.AddNew();
    const barChart = page.Visuals.AddNew(BarChart);

    // Auto configure to select axis.
    barChart.AutoConfigure();

    // Proceed with custom configuration.
    barChart.Title = "Horizontal Bar Chart";
    barChart.Orientation = BarChartOrientation.Horizontal;
}

RegisterEntryPoint(addHorizontalBarChart);
