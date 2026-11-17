# Spotfire.Dxp.Application.Visuals.FittingModels

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/visuals/fittingmodels`, e.g. `import { ArpsDeclineCurveFittingModel } from "spotfire/dxp/application/visuals/fittingmodels";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Visuals.FittingModels

- **ArpsDeclineCurveFittingModel** (class; extends FittingModel; implements ITransactions) [since 2.5]: A model for Arps Decline Curve fitting and forecasting.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - ActiveForecastEndMode, BParameter, DiParameter, DLim, DLimExpression, FittedCurve, ForecastCurve, ForecastTime, ForecastTimeExpression, QEcl, QEclExpression, QiParameter, StartAtLastBreak, TimeUnit, TransitionPoint
- **ArpsTimeUnit** (class; extends Enum) [since 2.5]: Specifies the time unit used in the Arps decline curve.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - static: Day, Month, Unknown, Year
- **ColumnValuesLine** (class; extends FittingModel; implements ITransactions): Represents a computer of multilines from a pair of data columns.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - AffectAxisRanges, BreakOnEmpty, DataTableReference, Line, SortColumnReference, XColumnReference, YColumnReference
- **CurveFitParameter** (class; extends DocumentNode; implements ITransactions) [since 2.5]: Reusable, curve-agnostic document node representing a single fit parameter with a selectable CurveFitParameterMode and three editable expressions (fixed valu...
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - FixedExpression, FixedValue, LowerBound, LowerBoundExpression, Mode, UpperBound, UpperBoundExpression
- **CurveFitParameterMode** (class; extends Enum) [since 2.5]: The currently selected mode for a CurveFitParameter.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - static: Automatic, Bounded, Fixed
- **ExponentialFittingModel** (class; extends FittingModel; implements ITransactions): The exponential fitting model defines an exponential curve that minimizes the sum-of-squares of the y-distances between the data and the curve.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Curve
- **FittingModel** (class; extends DocumentNode; implements ITransactions): Abstract base class for fitting models.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - CalculateOnUntransformedValues, Enabled, IndividualFittingModes, LimitToMarking, ManualUpdate, TypeId
  - GetResultsDataSource(), Update()
- **FittingModelCollection** (class; extends DocumentNodeListBase; implements ITransactions): Collection of FittingModels.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - LabelFontMetadata, LegendItem, Item
  - [Symbol.iterator](), AddColumnValuesLine(), AddCurve(), AddForecastHoltWinters(), AddHorizontalLine(), AddNew(), AddStraightLineFit(), AddVerticalLine(), Clear(), Remove()
- **FittingModelConfigurator** (class): Provides methods for configuring the fitting model during the |ConfigureModelCore(configurator).
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - AddDefaultDetails(), AddDetail(), RegisterResultVariable(), SetCurveExpression(), SetCurveExpressions(), SetPointExpressions()
- **FittingModelData** (class): Handles the values to which a curve should be fitted by a FittingModel.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - CreateXCursor(), CreateYCursor(), GetRows()
- **FittingModelLayer** (class; extends Layer; implements ITransactions) [since 2.5]: Represent a layer for a fittingModel.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - FittingModel
- **FittingModelOutput** (class): Handles results and errors from a fitting operation on a FittingModel.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - SetError(), SetResult()
- **FittingModelTypeIdentifiers** (class): Defines the type identifiers for built-in fitting models.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - static: ArpsDeclineCurveFittingModel, ColumnValuesLine, ExponentialFittingModel, ForecastHoltWintersFittingModel, GaussianFittingModel, LogarithmicFittingModel, LogisticRegressionFittingModel, PolynomialFittingModel, PowerFittingModel, Q1Q3LineFittingModel, ReferenceCurveFittingModel, ReferenceCurveFromTableFittingModel, ReferenceLineFittingModel, ReferenceLineFromTableFittingModel, StraightLineFittingModel
- **ForecastHoltWintersFittingModel** (class; extends FittingModel; implements ITransactions): A model contining the parameters for a Holt-Winters forecast.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - AllowEmptyValueReplacement, AutomaticFrequency, ConfidenceCurve, ConfidenceLevel, FittedCurve, ForecastCurve, Frequency, FrequencyExpression, Level, Seasonal, SeasonalModelType, TimePointsAhead, TimePointsAheadExpression, Trend, UseSeasonal, UseTrend
- **GaussianFittingModel** (class; extends FittingModel; implements ITransactions): Represents a Gausssian fitting model that defines a Gaussian curve that minimizes the sum-of-squares of the y-distances between the data and the curve.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Amplitude, AmplitudeIsFixed, AmplitudeParameter, Curve, Position, PositionIsFixed, PositionParameter, Width, WidthIsFixed, WidthParameter
- **HoltWintersSeasonalModelType** (class; extends Enum): HoltWintersModelType lists the available options for the SeasonalModelType parameter for ForecastHoltWintersFittingModel.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - static: Additive, Multiplicative
- **IndividualFittingModes** (class; extends Enum): The visualization features to calculate curves for.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - static: Color, Line, None, Shape, Trellis
- **LogarithmicFittingModel** (class; extends FittingModel; implements ITransactions): The logarithmic fitting model defines a logarithmic curve that minimizes the sum-of-squares of the y-distances between the data and the curve.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Curve
- **LogisticRegressionFittingModel** (class; extends FittingModel; implements ITransactions): The logistic regression fitting model defines a logistic regression curve that minimizes the sum-of-squares of the y-distances between the data and the curve.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - AssumedXTransformType, Curve, FixedMax, FixedMin, HasFixedMax, HasFixedMin, InflectionPoint, MaxParameter, MinParameter
- **PolynomialFittingModel** (class; extends FittingModel; implements ITransactions): The polynomial fitting model defines a polynomial curve that minimizes the sum-of-squares of the y-distances between the data and the curve.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Curve, Degree
- **PowerFittingModel** (class; extends FittingModel; implements ITransactions): The power fitting model defines a power curve that minimizes the sum-of-squares of the y-distances between the data and the curve.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Curve
- **Q1Q3LineFittingModel** (class; extends FittingModel; implements ITransactions) [since 2.5]: A model for a Q1-Q3 line.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
- **ReferenceCurve** (class; extends DocumentNode; implements ITransactions): A reference curve is used to visualize the results from a fitting model.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Color, CustomDisplayName, Details, DisplayName, Expression, IsBackground, LineStyle, Name, Visible, Width
- **ReferenceCurveFittingModel** (class; extends FittingModel; implements ITransactions): Used to display a reference curve.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - BeginExpression, Curve, DataTableDetailItemsExpression, DataTableEnabled, DataTableReference, EndExpression, Expression
- **ReferenceDetailItem** (class; extends DocumentNode; implements ITransactions): Represents reference item details shown in tooltips or labels.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - DisplayName, Formatter, Name, ShowInLabel, ShowInTooltip, SupportsFormatter
- **ReferenceDetailItemCollection** (class; extends DocumentNodeListBase; implements ITransactions): A collection of ReferenceDetailItem shown in tooltips or labels.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Item
  - [Symbol.iterator]()
- **ReferenceLineFittingModel** (class; extends FittingModel; implements ITransactions): Represents a horizontal or vertical reference line.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - AffectAxisRanges, DataTableDetailItemsExpression, DataTableEnabled, DataTableReference, Expression, IsHorizontal, Line, UseAxisTransform
- **ReferencePoint** (class; extends DocumentNode; implements ITransactions): A reference point is used to visualize the results from a fitting model.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - AffectAxisRanges, Color, CustomDisplayName, Details, DisplayName, IsBackground, MarkerShape, Name, Size, Visible, XExpression, YExpression
- **ResultValue** (class): Represents a result value for a result variable in a fitting operation.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Value, VariableName
- **StraightLineFittingModel** (class; extends FittingModel; implements ITransactions): The straight line fitting model defines a straight line that minimizes the sum-of-squares of the y-distances between the data and the line.
  - import: `spotfire/dxp/application/visuals/fittingmodels`
  - Line

## Spotfire.Dxp.Application.Visuals.FittingModels.ArpsDeclineCurveFittingModel

- **ForecastEndMode** (class; extends Enum) [since 2.5]: Determines how the end of the forecast is controlled.
  - static: EconomicLimit, Time
