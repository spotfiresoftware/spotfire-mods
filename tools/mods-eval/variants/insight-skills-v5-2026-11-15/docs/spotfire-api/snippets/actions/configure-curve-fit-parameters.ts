import { ScatterPlot } from "spotfire/dxp/application/visuals";
import { CurveFitParameterMode, GaussianFittingModel } from "spotfire/dxp/application/visuals/fittingmodels";

export function configureCurveFitParameters({ document }: ConfigureCurveFitParametersParameters) {
    const scatterPlot = document.ActiveVisualReference?.As(ScatterPlot);
    if (scatterPlot == null) {
        throw new Error("Activate a scatter plot before running this script.");
    }

    const gaussian = scatterPlot.FittingModels.AddNew(GaussianFittingModel);

    // Hold the peak where we know it is and keep the width plausible. The amplitude is left on
    // Automatic, so the solver still has something to fit.
    gaussian.PositionParameter.Mode = CurveFitParameterMode.Fixed;
    gaussian.PositionParameter.FixedExpression = "0";
    gaussian.WidthParameter.Mode = CurveFitParameterMode.Bounded;
    gaussian.WidthParameter.LowerBoundExpression = "0.5";
    gaussian.WidthParameter.UpperBoundExpression = "5";

    // Fit against the raw values even when the axis has a scale transform applied.
    gaussian.CalculateOnUntransformedValues = true;
}

RegisterEntryPoint(configureCurveFitParameters);
