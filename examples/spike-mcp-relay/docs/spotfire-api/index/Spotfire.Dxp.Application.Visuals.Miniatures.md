# Spotfire.Dxp.Application.Visuals.Miniatures

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/visuals/miniatures`, e.g. `import { BulletGraphColorRange } from "spotfire/dxp/application/visuals/miniatures";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Visuals.Miniatures

- **BulletGraphColorRange** (class; extends DocumentNode; implements ITransactions): Represents a qualititave range in a bullet graph.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Color, DisplayName, Expression
- **BulletGraphColorRangeCollection** (class; extends DocumentNode; implements ITransactions): Represents a collection of color range items.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Count, Item
  - [Symbol.iterator](), AddNew(), Clear(), GetEnumerator(), IndexOf(), Remove()
- **BulletGraphMiniatureVisualization** (class; extends MiniatureVisualization; implements ITransactions): A miniature visualization that can render bullet graphs.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - ColorRanges, ComparativeValueColor, ComparativeValueExpression, Details, ShowColorRanges, ValueAxis, ValueColor
- **BulletGraphMiniatureVisualizationDetails** (class; extends MiniatureVisualizationDetails; implements ITransactions): Representation of detail information for a BulletGraphMiniatureVisualization.
  - import: `spotfire/dxp/application/visuals/miniatures`
- **BulletGraphScaleAxis** (class; extends ScaleAxisBase; implements ITransactions): Represents a bullet graph scale axis.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Scale
- **CalculatedValueAxis** (class; extends Axis; implements ITransactions): Axis used to define symbols within a visualization.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Formatting, Rules
- **CalculatedValueMiniatureVisualization** (class; extends MiniatureVisualization; implements ITransactions): A miniature visualization that can render single values.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Details, ValueAxis
- **CalculatedValueMiniatureVisualizationDetails** (class; extends MiniatureVisualizationDetails; implements ITransactions): Representation of detail information for a CalculatedValueMiniatureVisualization.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Value
- **CalculatedValueRule** (class; extends DocumentNode; implements ITransactions): Represents a rule that uses a boolean condition to determine appearance of a calculated value.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Color, FontStyleFlags, ManualDisplayName, RuleCondition
- **CalculatedValueRuleCollection** (class; extends DocumentNode; implements ITransactions): Represents the set of rules in a CalculatedValueMiniatureVisualization that are used to determine the color and fontstyle of the rendered value.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Count, Item
  - [Symbol.iterator](), AddBottomNRule(), AddExpressionRule(), AddRangeRule(), AddStringRule(), AddThresholdRule(), AddTopNRule(), Clear(), Contains(), GetEnumerator(), IndexOf(), Move(), Remove()
- **GraphicalTable** (class; extends Visualization; implements ITransactions): Represents a tabular visualization with miniature visualizations in its cells.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - AdditionalValueRowHeight, ColumnHeaderLineCount, Columns, HeaderColumnWidth, IndicateHiddenRows, RowAxis, ShowCellBorders, ShowHeaderColumnHeader, ShowHeaderRow, ShowRowAxisSelector, ShowTopNRows, SortInfos, TableFontMetadata, TableHeaderFontMetadata, TableSectionHeaderFontMetadata, TopNRowCount
- **GraphicalTableColumn** (class; extends DocumentNode; implements ITransactions): Represents a column in a visualization grid.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - ShowTitle, Title, Visualization, Width
- **GraphicalTableColumnCollection** (class; extends DocumentNode; implements ITransactions): Represents the text area control for a dynamically computed value.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Count, Item
  - [Symbol.iterator](), AddDuplicate(), AddNew(), Clear(), GetColumn(), GetEnumerator(), IndexOf(), Move(), Remove(), RemoveAt()
- **GraphicalTableColumnSortInfo** (class; extends DocumentNode; implements ITransactions): Represents a sorted column.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - ColumnReference, SortMode
- **GraphicalTableColumnSortInfoCollection** (class; extends DocumentNode; implements ITransactions): Represents a list of columns to sort by.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - [Symbol.iterator](), Add(), Clear(), GetEnumerator(), Remove(), TryGetSortInfo()
- **IconAxis** (class; extends Axis; implements ITransactions): Axis used to define symbols within a visualization.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Rules
- **IconMiniatureVisualization** (class; extends MiniatureVisualization; implements ITransactions): A miniature visualization that can render icons.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Details, IconAxis, IconSize, TextAlignment
- **IconMiniatureVisualizationDetails** (class; extends MiniatureVisualizationDetails; implements ITransactions): Representation of detail information for a IconMiniatureVisualization.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Icon
- **IconRule** (class; extends DocumentNode; implements ITransactions): IconRule is a base class for rules that use a boolean condition to determine color and shape.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Color, ManualDisplayName, RuleCondition, Shape
- **IconRuleCollection** (class; extends DocumentNode; implements ITransactions): Represents the set of rules in a IconMiniatureVisualization that are used to determine the icon that is rendered.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Count, Item
  - [Symbol.iterator](), AddBottomNRule(), AddExpressionRule(), AddRangeRule(), AddStringRule(), AddThresholdRule(), AddTopNRule(), Clear(), Contains(), GetEnumerator(), IndexOf(), Move(), Remove()
- **MiniatureVisualization** (class; extends Visualization; implements ITransactions): A miniature visualization that can be embedded in a GraphicalTable.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - InheritFiltering, SupportsSorting
- **MiniatureVisualizationActionContext** (class): Holds context information for an action invoked on a miniature visualization.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - HierarchyPathValues, Value, Visualization
- **MiniatureVisualizationDetails** (class; extends Details; implements ITransactions): Representation of bar detail information for a MiniatureVisualization.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Action, Rows
- **SparklineMiniatureVisualization** (class; extends MiniatureVisualization; implements ITransactions): A miniature visualization that can render sparklines.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Details, LineColor, LineWidth, ShowStartValue, ShowStopValue, ValueColumnWidth, XAxis, YAxis
- **SparklineMiniatureVisualizationDetails** (class; extends MiniatureVisualizationDetails; implements ITransactions): Representation of detail information for a SparklineMiniatureVisualization.
  - import: `spotfire/dxp/application/visuals/miniatures`
- **SparklineXAxis** (class; extends Axis; implements ITransactions): The X axis of a sparkline.
  - import: `spotfire/dxp/application/visuals/miniatures`
- **SparklineYAxis** (class; extends SparklineYAxisBase; implements ITransactions): The Y axis of a sparkline.
  - import: `spotfire/dxp/application/visuals/miniatures`
- **SparklineYAxisBase** (class; extends Axis; implements ITransactions): The Y axis of a sparkline.
  - import: `spotfire/dxp/application/visuals/miniatures`
  - Formatting, IndividualScaling
