# Spotfire.Dxp.Application.Visuals.ConditionalColoring

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/visuals/conditionalcoloring`, e.g. `import { CategoricalColorRule } from "spotfire/dxp/application/visuals/conditionalcoloring";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Visuals.ConditionalColoring

- **CategoricalColorRule** (class; extends ColorRule; implements ITransactions): Represents a color rule for categorical coloring.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Count, Item
  - GetExplicitCategories(), SetColors()
- **ColorBreakpoint** (class; extends DocumentNode; implements ITransactions): A ColorBreakPoint is a breakpoint in a gradient or segmented continuous scale.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Color, ManualDisplayName, Value
- **ColorBreakpointCollection** (class; extends DocumentNode; implements ITransactions): Class ColorBreakpointCollection represents a set of breakpoints in a gradient or segmented continuous scale.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Count, Item
  - [Symbol.iterator](), Add(), Clear(), GetEnumerator(), IndexOf(), Move(), Remove(), RemoveAt()
- **ColorByOtherExpression** (class; extends ExpressionColumn; implements ITransactions): Class containing expression used to override default coloring expression.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Enabled
- **Coloring** (class; extends DocumentNode; implements ITransactions): Represents a color scheme used to color a visualization.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - ColorByOther, Count, DefaultColor, DisplayName, EmptyColor, EvaluatePerColumn, EvaluatePerTrellis, SetColorOnText, Item
  - [Symbol.iterator](), AddBottomNRule(), AddCategoricalColorRule(), AddContinuousColorRule(), AddExpressionRule(), AddRangeRule(), AddStringColorRule(), AddThresholdColorRule(), AddTopNRule(), Apply(), Clear(), Contains(), GetColorForCategory(), GetEnumerator(), IndexOf(), Move(), Remove(), SaveAs(), SaveAs() [LibraryWrite], SetColorForCategory()
- **ColoringCollection** (class; extends DocumentNode; implements ITransactions): Manages a set of Coloring instances, and mappings between CategoryKey values and Coloring instances.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Count, DefaultBooleanReference, DefaultDateReference, DefaultDateTimeReference, DefaultNumericReference, DefaultStringReference, DefaultTimeReference, DefaultTimeSpanReference, LegendItem, Item
  - [Symbol.iterator](), AddCopy(), AddMapping(), AddNew(), Clear(), Contains(), GetCategories(), GetCategoriesForColoring(), GetColoringForCategory(), Remove(), RemoveAt(), RemoveMapping()
- **ColoringTemplateCollection** (class; extends DocumentNode; implements ITransactions): Collection class used to store templates used for coloring in visualizations.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Count, Item
  - [Symbol.iterator](), AddCopy(), AddFromLibrary() [LibraryRead], AddFromStream(), AddNew(), Clear(), Contains(), RemoveAt(), TryGetValue()
- **ColorRule** (class; extends DocumentNode; implements ITransactions): Class ColorRule is an abstract base class for rules used to modify the color of visualization items.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - ManualDisplayName
- **ConditionalColorRule** (class; extends ColorRule; implements ITransactions): ConditionalColorRule is a base class for rules that use a boolean condition to determine color.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Color
- **ConditionValue** (class): ConditionValue is used to specify values used in conditional coloring.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Type, Value
  - Equals(), GetHashCode()
  - static: CreateExpression(), CreateLiteral(), CreatePercentileValue(), CreatePercentValue(), AverageValue, Empty, MaxValue, MedianValue, MinValue
- **ConditionValueType** (class; extends Enum): The ConditionValueType describes the type of a ConditionValue.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - static: AverageValue, Expression, Literal, MaxValue, MedianValue, MinValue, Percent, Percentile
- **ContinuousColorRule** (class; extends ColorRule; implements ITransactions): Represents a color rule with gradients or fixed color intervals.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Breakpoints, IntervalMode
- **ExpressionColorRule** (class; extends ConditionalColorRule; implements ITransactions): ExpressionColorRule represents a ColorRule that uses a custom expression to define where it is applied.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - Expression
- **IntervalMode** (class; extends Enum): Appearance of the intervals between break points.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - static: Gradient, Segments
- **RangeColorRule** (class; extends ConditionalColorRule; implements ITransactions): RangeColorRule represents a ColorRule that is used to color all values within a range.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - EndValue, EndValueManualDisplayName, StartValue, StartValueManualDisplayName
- **RuleComparisonOperator** (class; extends Enum): Comparison operator for usage with ThresholdColorRule instances.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - static: Equal, Greater, GreaterOrEqual, Less, LessOrEqual, NotEqual
- **StringColorRule** (class; extends ConditionalColorRule; implements ITransactions): StringColorRule represents a ColorRule that is used to color strings by comparing them to another string.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - ComparisonOperator, StringValue, StringValueManualDisplayName
- **StringComparisonOperator** (class; extends Enum): Comparison operator for usage with StringColorRule instances.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - static: Contains, EndsWith, Equal, NotEqual, StartsWith
- **ThresholdColorRule** (class; extends ConditionalColorRule; implements ITransactions): ThresholdColorRule represents a ColorRule that is used to color all values by how they relate to a specified threshold.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - ComparisonOperator, Threshold, ThresholdManualDisplayName
- **TopBottomColorRule** (class; extends ConditionalColorRule; implements ITransactions): TopBottomColorRule represents a ColorRule that colors the top or bottom n values.
  - import: `spotfire/dxp/application/visuals/conditionalcoloring`
  - IsBottom, Rank, RankManualDisplayName
