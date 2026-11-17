# Spotfire.Dxp.Application.Mods

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/mods`, e.g. `import { ActionModResource } from "spotfire/dxp/application/mods";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Mods

- **ActionModResource** (class)
  - import: `spotfire/dxp/application/mods`
  - LoadResource()
- **ActionModScriptArgument** (class) [since 2.5]: Represents an argument to pass to a script in an action mod.
  - import: `spotfire/dxp/application/mods`
- **ActionModScriptArgumentDataView** (class; extends ActionModScriptArgument) [since 2.5]: Represents a data view argument to pass to a script in an action mod.
  - import: `spotfire/dxp/application/mods`
- **ActionModScriptArgumentExpression** (class; extends ActionModScriptArgument) [since 2.5]: Represents an expression argument to pass to a script in an action mod.
  - import: `spotfire/dxp/application/mods`
- **ActionModScriptArgumentLiteral** (class; extends ActionModScriptArgument) [since 2.5]: Represents a literal value argument to pass to a script in an action mod.
  - import: `spotfire/dxp/application/mods`
- **ActionModScriptArgumentNode** (class; extends ActionModScriptArgument) [since 2.5]: Represents a literal value argument to pass to a script in an action mod.
  - import: `spotfire/dxp/application/mods`
- **ActionModScriptDetails** (class) [since 2.6]: Identifies a script in an action mod.
  - import: `spotfire/dxp/application/mods`
  - ModIdentifier, ScriptId
- **ActionModScriptInvocation** (class) [since 2.5]: A specification for an invocation of a script in an action mod.
  - import: `spotfire/dxp/application/mods`
- **ActionModScriptUtils** (class)
  - import: `spotfire/dxp/application/mods`
  - CreateScriptInvocation()
- **ModAxis** (class; extends Axis; implements ITransactions) [since 2.1]: Represents an axis in a ModVisualization.
  - import: `spotfire/dxp/application/mods`
  - LegendItem, ShowAxisSelector
- **ModDataViewVisualization** (class; extends Visualization; implements ITransactions) [since 2.3]: Represents a data view in a mod visualization.
  - import: `spotfire/dxp/application/mods`
  - Axes, AxesNames, ColorAxis, Details, HasColorAxis, HasTooltips, Name
  - Axis()
- **ModIdentifier** (class) [since 2.1]: Identifies a Mod that can be used in the Document.
  - import: `spotfire/dxp/application/mods`
  - Id, Name, Version
- **ModLayer** (class; extends ModVisualizationBase; implements ITransactions) [since 2.4]: Represents a layer in a ModVisualization.
  - import: `spotfire/dxp/application/mods`
  - LayerType
  - AddDuplicate()
- **ModLayerCollection** (class; extends DocumentNode; implements ITransactions) [since 2.4]: A collection of ModLayers in a ModVisualization.
  - import: `spotfire/dxp/application/mods`
  - Count, Item
  - [Symbol.iterator](), AddLayer(), Clear(), Move(), Remove(), RemoveAll(), RemoveAt(), TryGetLayer()
- **ModLegendAxisItem** (class; extends LegendAxisItem; implements ITransactions) [since 2.1]: Represents a legend item for a ModAxis.
  - import: `spotfire/dxp/application/mods`
- **ModManager** (class; extends DocumentNode; implements ITransactions) [since 2.1]: Manages the Mods in a document.
  - import: `spotfire/dxp/application/mods`
  - GetActionModsIncludingPinned(), GetVisualizationModsIncludingPinned(), TryLoadVisualizationModFromLibrary() [LibraryRead]
- **ModNotificationAction** (class) [since 2.6]: Represents an action on a notification created from an action mod.
  - import: `spotfire/dxp/application/mods`
  - static: Create()
- **ModProperty** (class; extends DocumentNode; implements ITransactions) [since 2.1]: Represents the base class for custom properties owned by a ModVisualization.
  - import: `spotfire/dxp/application/mods`
  - Name
- **ModPropertyGeneric** (class; extends ModProperty; implements ITransactions) [since 2.1]: Represents a property owned by a ModVisualization.
  - Value
- **ModVisualization** (class; extends ModVisualizationBase; implements ITransactions) [since 2.1]: Represents a ModVisualization.
  - import: `spotfire/dxp/application/mods`
  - Layers, ModIdentifier
- **ModVisualizationBase** (class; extends ModDataViewVisualization; implements ITransactions) [since 2.4]: Shared base implementation for mod visualizations and layers.
  - import: `spotfire/dxp/application/mods`
  - Id, NamedDataViews, Properties
  - Property(), TryGetNamedDataView()
