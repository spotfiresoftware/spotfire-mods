# Spotfire.Dxp.Application.Visuals.ReferenceElements

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/visuals/referenceelements`, e.g. `import { Area } from "spotfire/dxp/application/visuals/referenceelements";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Visuals.ReferenceElements

- **Area** (class; extends DocumentNode; implements ITransactions) [since 2.2]: Represents an area in a reference element, which can have fill and stroke properties.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Fill, FillEnabled, Stroke, StrokeEnabled
- **Band** (class; extends Area; implements ITransactions) [since 2.2]: Represents a band in a reference element.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Stepped
- **BarSegmentHandling** (class; extends Enum) [since 2.2]: An enum used to specify how reference elements are rendered on a BarChart or CombinationChart for different values of StackMode.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - static: AdaptToSideBySide, None
- **Box** (class; extends Area; implements ITransactions) [since 2.2]: Represents a box in a reference element.
  - import: `spotfire/dxp/application/visuals/referenceelements`
- **CategoryAxis** (class; extends Enum) [since 2.4]: Used to denote an axis.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - static: X, Y
- **ColumnNameMatch** (class; extends Enum) [since 2.2]: Describes which axis of a visualization to extract the column names from and treat like a pseudo column that is matched against a column in a secondary table.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - static: ValueAxis, XAxis, YAxis
- **DisplayNameGranularity** (class; extends Enum) [since 2.4]: Display name granularity determines whether to show one or multiple display name labels.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - static: All, FirstOnly
- **Label** (class; extends DocumentNode; implements ITransactions) [since 2.2]: Represents a label configuration in a reference element.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Enabled, LabelFont, Style
- **LabelStyle** (class) [since 2.2]: Represents the settings for a label in the context of a ReferenceLayer.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - ShowDisplayName, ShowValue, TextAlign, TextDirection, VerticalTextAlign
  - Equals(), WithShowDisplayName(), WithShowValue(), WithTextAlign(), WithTextDirection(), WithVerticalTextAlign()
- **LegendReferenceLayerItem** (class; extends LegendItem; implements ITransactions) [since 2.3]: Represents a legend item for a reference layer.
  - import: `spotfire/dxp/application/visuals/referenceelements`
- **LegendReferenceLayerTitleItem** (class; extends LegendTextItem; implements ITransactions) [since 2.5]: Represents a legend item containing the title of a reference layer.
  - import: `spotfire/dxp/application/visuals/referenceelements`
- **Line** (class; extends DocumentNode; implements ITransactions) [since 2.2]: Represents disjunct lines that are rendered on the values computed by a reference element.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Enabled, Stroke
- **LineConnection** (class; extends DocumentNode; implements ITransactions) [since 2.2]: Represents how lines are rendered to connect the values computed by a reference element.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Enabled, Stepped, Stroke
- **Marker** (class; extends DocumentNode; implements ITransactions) [since 2.2]: Represents a marker that is rendered on the values (Expression and SecondaryExpression) computed by a reference element.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Enabled, Style
- **ReferenceLayer** (class; extends Layer; implements ITransactions) [since 2.2]: Represents a layer of reference elements.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Band, BarSegmentHandling, Box, ColorAxis, ColumnNameMatchTarget, Data, Details, ElementByAxis, EvaluationModes, Expression, IsBackground, Label, Legend, LegendItem, LegendTitleItem, LimitByMarking, Line, LineConnection, Marker, Relations, SecondaryExpression, SecondaryValueColumn, Transparency, ValueAxis, ValueColumn, Width, XAxis
- **ReferenceLayerColorAxis** (class; extends ColorAxis; implements ITransactions) [since 2.5]: Color axis for reference layers.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - InheritScale
- **ReferenceLayerData** (class; extends DocumentNode; implements ITransactions) [since 2.5]: Represents the data for a layer of reference elements.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - ApplyParentDataLimiting, ColumnNameMatchTarget, DataTableReference, EvaluationModes, Filterings, LimitByMarking, LimitingMarkingsEmptyBehavior, MarkingCombinationMethod, Relations, ShowMultipleTablesMismatchWarnings, UseActiveFiltering, ValueAxis, WhereClauseExpression
- **ReferenceLayerDetails** (class; extends Details; implements ITransactions) [since 2.3]: Representation of detail information for elements in a ReferenceLayer.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - CategoryBy, ColorBy, ElementBy, LayerName, Values
- **ReferenceLayerElementByAxis** (class; extends Axis; implements ITransactions) [since 2.5]: Categorical axis for reference-layer element-by grouping.
  - import: `spotfire/dxp/application/visuals/referenceelements`
- **ReferenceLayerXAxis** (class; extends Axis; implements ITransactions) [since 2.5]: Axis for reference-layer category/grouping without introducing a scale axis.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - IncludeInAxisRange
- **ReferenceStatistic** (class; extends DocumentNode; implements ITransactions) [since 2.4]: Represents a statistic measure shown in a ReferenceStatisticLayer.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - DisplayName, Expression
- **ReferenceStatisticCollection** (class; extends DocumentNode; implements ITransactions) [since 2.4]: Represents a collection of ReferenceStatistic instances.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Count
  - [Symbol.iterator](), AddNew(), Clear(), GetEnumerator(), Remove()
- **ReferenceStatisticLayer** (class; extends Layer; implements ITransactions) [since 2.4]: Represents a layer of reference statistics elements.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - BarSegmentHandling, CategoriesFrom, ColumnNameMatchTarget, Data, EvaluationModes, LabelFont, LimitByMarking, ReferenceStatisticCollection, Relations, RenderArea, Span, Style, Width
  - AddNew()
- **ReferenceValueColumn** (class; extends ExpressionColumn; implements ITransactions) [since 2.5]: Represents an expression for a reference value.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - IncludeInAxisRange
- **ReferenceValueEvaluationModes** (class; extends Enum) [since 2.2]: Controls for which subsets of the data a reference value is computed.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - static: All, Category, Color, None, Trellis
- **RenderArea** (class; extends Enum) [since 2.4]: Render area
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - static: InPanels, OutsideFar, OutsideNear
- **StatisticStyle** (class) [since 2.4]: Represents the style settings for statistics in the context of a ReferenceStatisticLayer.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - Color, ColorLightnessFactor, ColorType, DisplayNameGranularity, HorizontalAlignment, ShowDisplayName, TextDirection, VerticalAlignment
  - Equals(), WithColor(), WithDefaultColor(), WithDisplayName(), WithoutDisplayName(), WithTextAlign(), WithTextDirection(), WithVerticalAlign()
- **ValueAxis** (class; extends Enum) [since 2.2]: Used to denote which axis that should be treated as the value axis.
  - import: `spotfire/dxp/application/visuals/referenceelements`
  - static: X, Y

## Spotfire.Dxp.Application.Visuals.ReferenceElements.Area

- **PropertyNames** (class) [since 2.2]: Declares property name constants for the public properties of Area.

## Spotfire.Dxp.Application.Visuals.ReferenceElements.Band

- **PropertyNames** (class; extends PropertyNames) [since 2.2]: Declares property name constants for the public properties of Band.

## Spotfire.Dxp.Application.Visuals.ReferenceElements.Box

- **PropertyNames** (class; extends PropertyNames) [since 2.2]: Declares property name constants for the public properties of Box.
