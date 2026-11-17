# Spotfire.Dxp.Application.Visuals.WaferMap

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/visuals/wafermap`, e.g. `import { BasemapElement } from "spotfire/dxp/application/visuals/wafermap";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Visuals.WaferMap

- **BasemapElement** (class; extends DocumentNode; implements ITransactions) [since 2.6]: Represents a single element of a BasemapLayer (for example the wafer outline, die grid, exposure field grid or crosshair).
  - import: `spotfire/dxp/application/visuals/wafermap`
  - Enabled, Stroke, Transparency
- **BasemapLayer** (class; extends Layer; implements ITransactions) [since 2.6]: Represents a supporting basemap layer in the WaferMap.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - ConfigurationId, ConfigurationSourceType, ConfigurationVisualizationReference, Crosshair, DieGrid, EdgeExclusion, EdgeExclusionPercent, FieldGrid, NotchScaleFactor, Outline
- **ConfigurationByAxis** (class; extends CategoricalAxisBase; implements ITransactions) [since 2.6]: Represents an axis that refers to a wafer configuration.
  - import: `spotfire/dxp/application/visuals/wafermap`
- **ConfigurationSourceType** (class; extends Enum) [since 2.6]: Specifies the source type for the wafer configuration.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - static: Column, Predefined, Visualization
- **DieLayerVisualization** (class; extends WaferMapLayerVisualization; implements ITransactions) [since 2.6]: Die layer visualization for wafer maps.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - ColorAxis, ConfigurationByAxis, ConfigurationId, ConfigurationSourceType, XDieAxis, YDieAxis
  - TryGenerateWaferConfigurationTable()
- **DieLayerVisualizationDetails** (class; extends Details; implements ITransactions) [since 2.6]: Class representing wafer map die layer detail information, typically displayed in tooltips.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - Color, XDie, YDie
- **DieXyAxis** (class; extends Axis; implements ITransactions) [since 2.6]: Axis used for the die X and die Y axes of a DieLayerVisualization.
  - import: `spotfire/dxp/application/visuals/wafermap`
- **LegendLayerTitleItem** (class; extends LegendTextItem; implements ITransactions) [since 2.6]: Represents a legend item containing the title of a wafer map data layer visualization.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - Title
- **WaferMap** (class; extends TrellisVisualization; implements ITransactions) [since 2.6]: Representation of a wafer map.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - ConfigurationTableReference, InteractionMode, InteractiveLayerReference, LayerHandlerState, Layers, MarkingMode, ShowInteractionMode, ShowLayerHandler, ShowNavigationControls, TrellisLayerReference, ViewExtent
- **WaferMapLayerCollection** (class; extends DocumentNode; implements ITransactions, IReadOnlyList, IReadOnlyCollection) [since 2.6]: Represents a collection of layers.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - Count, Item
  - [Symbol.iterator](), AddDuplicate(), AddNewBasemapLayer(), AddNewDieLayer(), AddNewMarkerLayer(), AddNewReferenceStatisticLayer(), GetEnumerator(), Move(), Remove(), RemoveAt()
- **WaferMapLayerVisualization** (class; extends TrellisVisualization; implements ITransactions) [since 2.6]: Represents a Visualization that is used as a layer in a WaferMap.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - LegendItem, TrellisingFollowsMainLayer
- **WaferMapMarkerLayerVisualization** (class; extends WaferMapLayerVisualization; implements ITransactions) [since 2.6]: The visualization for wafer map marker layers.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - ColorAxis, Details, DrawingOrderAxis, LabelColumn, LabelFont, LabelImageSize, LabelLayout, LabelRenderer, LabelVisibility, LineConnection, MarkerByAxis, MarkerClass, MarkerSize, MaxNumberOfLabels, RotationAxis, ShapeAxis, ShowEmptyLabels, SizeAxis, VectorMarker, XAxis, XJitter, YAxis, YJitter
  - SetLabelRenderer()
- **WaferMapMarkerLayerVisualizationDetails** (class; extends Details; implements ITransactions) [since 2.6]: Class representing wafer map marker layer detail information, typically displayed in tooltips.
  - import: `spotfire/dxp/application/visuals/wafermap`
  - Color, Marker, Rotation, Shape, Size, X, Y
