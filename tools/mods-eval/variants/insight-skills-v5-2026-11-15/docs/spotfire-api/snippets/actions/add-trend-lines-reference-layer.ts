import { AnalysisApplication, Visual } from "spotfire/dxp/application";
import {
    BarChart,
    BoxPlot,
    CombinationChart,
    LineChart,
    LineStyle,
    MarkerShape,
    MarkerType,
    ScatterPlot,
    WaterfallChart
} from "spotfire/dxp/application/visuals";
import { LayerCollection } from "spotfire/dxp/application/visuals/layers";
import { ReferenceValueEvaluationModes } from "spotfire/dxp/application/visuals/referenceelements";
import { NotificationService } from "spotfire/dxp/framework/applicationmodel";
import { ColorInfo } from "spotfire/dxp/framework/styles";

export function addTrendLinesReferenceLayer({ document, application }: AddTrendLinesReferenceLayerParameters) {

    // Determine if the active visualization supports reference layers.
    const layers = getLayerCollection(document.ActiveVisualReference);
    if (!layers) {
        notifyInfo(application, "Incompatible Visualization", "The active visualization does not support reference layers.");
        return;
    }

    const group = layers.AddNewGroup();
    group.Name = "Trend with std-dev band";

    const trendLineColor = new ColorInfo(255, 0, 0);
    const trendLine = group.Layers.AddNewReferenceLayer();

    trendLine.Name = "Trend Line";
    trendLine.Expression = "Avg([Axis.Y.Column])";
    trendLine.EvaluationModes = ReferenceValueEvaluationModes.Category.Or(ReferenceValueEvaluationModes.Trellis).Or(ReferenceValueEvaluationModes.Color);

    trendLine.LineConnection.Enabled = true;
    trendLine.LineConnection.Stroke = trendLine.LineConnection.Stroke
        .WithColor(trendLineColor)
        .WithWidth(3)
        .WithStyle(LineStyle.Single);

    trendLine.Marker.Enabled = true;
    trendLine.Marker.Style = trendLine.Marker.Style
        .WithColor(trendLineColor)
        .WithShape(new MarkerShape(MarkerType.CircleOutline));

    const band = group.Layers.AddNewReferenceLayer();
    band.Name = "Std Dev Band";
    band.Expression = trendLine.Expression + " + StdDev([Axis.Y.Column])";
    band.SecondaryExpression = trendLine.Expression + " - StdDev([Axis.Y.Column])";
    band.EvaluationModes = trendLine.EvaluationModes;
    band.Transparency = 0.5;

    band.Band.StrokeEnabled = false;
    band.Band.FillEnabled = true;
    band.Band.Fill = band.Band.Fill.WithColor(new ColorInfo(0, 200, 0, 0.5));

    band.LineConnection.Enabled = true;
    band.LineConnection.Stroke = band.LineConnection.Stroke
        .WithColor(new ColorInfo(0, 0, 0))
        .WithWidth(2)
        .WithStyle(LineStyle.Dash);

    group.Layers.Move(band, 0);
}

function getLayerCollection(visual: Visual | null): LayerCollection | undefined {
    return visual?.As(BarChart)?.Layers ??
        visual?.As(CombinationChart)?.Layers ??
        visual?.As(LineChart)?.Layers ??
        visual?.As(BoxPlot)?.Layers ??
        visual?.As(WaterfallChart)?.Layers ??
        visual?.As(ScatterPlot)?.Layers;
}

function notifyInfo(application: AnalysisApplication, title: string, summary: string) {
    const ns = application.GetService(NotificationService);
    ns?.AddInformationNotification(title, summary, "");
}

RegisterEntryPoint(addTrendLinesReferenceLayer);
